begin;

create table if not exists public.hotspot_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.hotspot_resolutions (
  id uuid primary key default gen_random_uuid(),
  cell_id text not null,
  note text not null check (char_length(note) between 3 and 400),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);

create table if not exists public.hotspot_reports (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  cell_id text not null,
  longitude numeric(8, 6) not null check (longitude between 77.35 and 77.90),
  latitude numeric(8, 6) not null check (latitude between 12.70 and 13.25),
  note text not null default '' check (char_length(note) <= 280),
  created_at timestamptz not null default clock_timestamp(),
  resolution_id uuid references public.hotspot_resolutions(id)
);

-- A separate receipt also remembers a request that found an existing report.
-- Retrying that request after resolution still refers to its original report.
create table if not exists public.hotspot_receipts (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  report_id uuid not null references public.hotspot_reports(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp()
);

create table if not exists public.hotspot_inbox (
  id uuid primary key default gen_random_uuid(),
  resolution_id uuid not null references public.hotspot_resolutions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  unique (resolution_id, user_id)
);

create unique index if not exists hotspot_one_active_report_per_resident
  on public.hotspot_reports (cell_id, user_id) where resolution_id is null;
create index if not exists hotspot_reports_by_resident
  on public.hotspot_reports (user_id, created_at desc, id);
create index if not exists hotspot_receipts_by_resident
  on public.hotspot_receipts (user_id, created_at desc);
create index if not exists hotspot_inbox_by_resident
  on public.hotspot_inbox (user_id, created_at desc, id);

alter table public.hotspot_admins enable row level security;
alter table public.hotspot_resolutions enable row level security;
alter table public.hotspot_reports enable row level security;
alter table public.hotspot_receipts enable row level security;
alter table public.hotspot_inbox enable row level security;
revoke all on public.hotspot_admins, public.hotspot_resolutions, public.hotspot_reports,
  public.hotspot_receipts, public.hotspot_inbox from public, anon, authenticated;
grant select on public.hotspot_resolutions, public.hotspot_inbox to service_role;

-- Retire the old public feed if the previous prototype migration was applied.
-- Preserve any historical rows in place for the project owner.
do $$
begin
  if to_regclass('public.shade_reports') is not null then
    revoke all on public.shade_reports from public, anon, authenticated;
    revoke select (id, kind, coordinates, level, category, title, note, observed_at, created_at)
      on public.shade_reports from public, anon, authenticated;
  end if;
  if to_regprocedure('public.submit_shade_report(jsonb)') is not null then
    revoke execute on function public.submit_shade_report(jsonb) from public, anon, authenticated;
  end if;
end;
$$;

create or replace function public.hotspot_active()
returns table (
  cell_id text, latitude numeric, longitude numeric, report_count integer,
  first_reported_at timestamptz, last_reported_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select reports.cell_id,
    12.70 + (split_part(reports.cell_id, ':', 2)::integer + 0.5) * 0.002,
    77.35 + (split_part(reports.cell_id, ':', 1)::integer + 0.5) * 0.002,
    count(*)::integer, min(reports.created_at), max(reports.created_at)
  from public.hotspot_reports as reports
  where reports.resolution_id is null
  group by reports.cell_id
  order by count(*) desc, reports.cell_id;
$$;

create or replace function public.hotspot_submit(
  p_id uuid, p_lng numeric, p_lat numeric, p_note text default ''
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  resident_id uuid := auth.uid();
  cleaned_note text := btrim(coalesce(p_note, ''));
  report_lng numeric(8, 6);
  report_lat numeric(8, 6);
  cell text;
  submitted_report public.hotspot_reports%rowtype;
  receipt_owner uuid;
  receipt_report_id uuid;
  day_count integer;
  burst_count integer;
  outcome text;
begin
  if resident_id is null then
    raise exception 'Sign in before marking a hotspot.' using errcode = '42501';
  end if;
  if p_id is null or p_lng is null or p_lat is null then
    raise exception 'Choose a hotspot on the map.' using errcode = '22023';
  end if;
  if p_lng not between 77.35 and 77.90 or p_lat not between 12.70 and 13.25 then
    raise exception 'Choose a location within Bengaluru.' using errcode = '22023';
  end if;
  if char_length(cleaned_note) > 280 then
    raise exception 'Keep the report note to 280 characters.' using errcode = '22023';
  end if;

  -- Lock in resident, request, cell order. Closing a hotspot uses the same cell lock.
  perform pg_advisory_xact_lock(313401, hashtext(resident_id::text));
  perform pg_advisory_xact_lock(313402, hashtext(p_id::text));
  select receipts.user_id, receipts.report_id into receipt_owner, receipt_report_id
    from public.hotspot_receipts as receipts where receipts.id = p_id;
  if receipt_owner is not null then
    if receipt_owner <> resident_id then
      raise exception 'This report ID is unavailable.' using errcode = '23505';
    end if;
    select * into submitted_report from public.hotspot_reports where id = receipt_report_id;
    outcome := case when submitted_report.resolution_id is null then 'already_reported' else 'resolved' end;
    return jsonb_build_object('id', submitted_report.id, 'cell_id', submitted_report.cell_id,
      'created_at', submitted_report.created_at, 'status', outcome);
  end if;

  select count(*), count(*) filter (where receipts.created_at >= now() - interval '5 minutes')
    into day_count, burst_count
    from public.hotspot_receipts as receipts
    where receipts.user_id = resident_id and receipts.created_at >= now() - interval '1 day';
  if day_count >= 30 or burst_count >= 6 then
    raise exception 'Report limit reached. Try again later.' using errcode = 'P0001';
  end if;

  report_lng := round(p_lng, 6);
  report_lat := round(p_lat, 6);
  -- The last cell includes the upper Bengaluru bounds.
  cell := least(274, floor((report_lng - 77.35) / 0.002)::integer)::text || ':'
    || least(274, floor((report_lat - 12.70) / 0.002)::integer)::text;
  perform pg_advisory_xact_lock(313403, hashtext(cell));

  select * into submitted_report from public.hotspot_reports
    where user_id = resident_id and cell_id = cell and resolution_id is null;
  if submitted_report.id is null then
    insert into public.hotspot_reports (id, user_id, cell_id, longitude, latitude, note)
      values (p_id, resident_id, cell, report_lng, report_lat, cleaned_note)
      returning * into submitted_report;
    outcome := 'created';
  else
    outcome := 'already_reported';
  end if;

  insert into public.hotspot_receipts (id, user_id, report_id)
    values (p_id, resident_id, submitted_report.id);
  return jsonb_build_object('id', submitted_report.id, 'cell_id', cell,
    'created_at', submitted_report.created_at, 'status', outcome);
end;
$$;

create or replace function public.hotspot_mine()
returns table (
  id uuid, cell_id text, latitude numeric, longitude numeric, note text, created_at timestamptz,
  resolved_at timestamptz, resolution_note text
)
language sql stable security definer set search_path = ''
as $$
  select reports.id, reports.cell_id, reports.latitude, reports.longitude, reports.note,
    reports.created_at, resolutions.created_at, resolutions.note
  from public.hotspot_reports as reports
  left join public.hotspot_resolutions as resolutions on resolutions.id = reports.resolution_id
  where reports.user_id = auth.uid()
  order by reports.created_at desc, reports.id;
$$;

create or replace function public.hotspot_is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.hotspot_admins where user_id = auth.uid());
$$;

create or replace function public.hotspot_resolve(
  p_cell_id text, p_note text, p_expected_first_reported_at timestamptz
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  cleaned_note text := btrim(coalesce(p_note, ''));
  first_reported_at timestamptz;
  new_resolution_id uuid;
  resolved_count integer;
begin
  if not public.hotspot_is_admin() then
    raise exception 'An authorised project administrator must resolve hotspots.' using errcode = '42501';
  end if;
  if char_length(cleaned_note) not between 3 and 400 then
    raise exception 'Describe the completed work in 3 to 400 characters.' using errcode = '22023';
  end if;
  if p_cell_id is null or p_cell_id !~ '^[0-9]{1,3}:[0-9]{1,3}$' or p_expected_first_reported_at is null then
    raise exception 'Choose an active hotspot and refresh its details.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(313403, hashtext(p_cell_id));
  select min(created_at) into first_reported_at from public.hotspot_reports
    where cell_id = p_cell_id and resolution_id is null;
  if first_reported_at is null then
    raise exception 'That hotspot has already been resolved.' using errcode = 'P0001';
  end if;
  if first_reported_at <> p_expected_first_reported_at then
    raise exception 'This hotspot has changed. Refresh it before resolving.' using errcode = 'P0001';
  end if;

  insert into public.hotspot_resolutions (cell_id, note, created_by)
    values (p_cell_id, cleaned_note, auth.uid()) returning id into new_resolution_id;
  with affected as (
    update public.hotspot_reports set resolution_id = new_resolution_id
      where cell_id = p_cell_id and resolution_id is null
      returning user_id
  )
  insert into public.hotspot_inbox (resolution_id, user_id)
    select new_resolution_id, affected.user_id from affected;
  get diagnostics resolved_count = row_count;

  return jsonb_build_object('resolution_id', new_resolution_id, 'report_count', resolved_count);
end;
$$;

create or replace function public.hotspot_notifications()
returns table (id uuid, cell_id text, note text, created_at timestamptz, read_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select inbox.id, resolutions.cell_id, resolutions.note, inbox.created_at, inbox.read_at
  from public.hotspot_inbox as inbox
  join public.hotspot_resolutions as resolutions on resolutions.id = inbox.resolution_id
  where inbox.user_id = auth.uid()
  order by inbox.created_at desc, inbox.id;
$$;

create or replace function public.hotspot_mark_read(p_notification_id uuid default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  updated_count integer;
begin
  update public.hotspot_inbox set read_at = clock_timestamp()
    where user_id = auth.uid() and read_at is null
      and (p_notification_id is null or id = p_notification_id);
  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

revoke all on function public.hotspot_active() from public, anon, authenticated;
grant execute on function public.hotspot_active() to anon, authenticated;

revoke all on function public.hotspot_submit(uuid, numeric, numeric, text), public.hotspot_mine(),
  public.hotspot_is_admin(), public.hotspot_resolve(text, text, timestamptz),
  public.hotspot_notifications(), public.hotspot_mark_read(uuid) from public, anon, authenticated;
grant execute on function public.hotspot_submit(uuid, numeric, numeric, text), public.hotspot_mine(),
  public.hotspot_is_admin(), public.hotspot_resolve(text, text, timestamptz),
  public.hotspot_notifications(), public.hotspot_mark_read(uuid) to authenticated;

commit;
