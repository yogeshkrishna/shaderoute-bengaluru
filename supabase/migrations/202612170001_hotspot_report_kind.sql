begin;

alter table public.hotspot_reports
  add column if not exists kind text not null default 'hot' check (kind in ('hot', 'cool'));

alter table public.hotspot_reports drop constraint if exists hotspot_only_hot_can_be_resolved;
alter table public.hotspot_reports add constraint hotspot_only_hot_can_be_resolved
  check (kind = 'hot' or resolution_id is null);

drop index if exists public.hotspot_one_active_report_per_resident;
create unique index if not exists hotspot_one_active_report_per_resident_and_kind
  on public.hotspot_reports (cell_id, user_id, kind) where resolution_id is null;

create or replace function public.hotspot_submit_report(
  p_id uuid, p_lng numeric, p_lat numeric, p_note text, p_share_pin boolean, p_kind text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  resident_id uuid := auth.uid();
  cleaned_note text := btrim(coalesce(p_note, ''));
  rounded_lng numeric(8, 6);
  rounded_lat numeric(8, 6);
  cell text;
  submitted_report public.hotspot_reports%rowtype;
  receipt_owner uuid;
  receipt_report_id uuid;
  day_count integer;
  burst_count integer;
  outcome text;
begin
  if resident_id is null then
    raise exception 'Sign in before marking a spot.' using errcode = '42501';
  end if;
  if p_id is null or p_lng is null or p_lat is null then
    raise exception 'Choose a spot on the map.' using errcode = '22023';
  end if;
  if p_lng not between 77.35 and 77.90 or p_lat not between 12.70 and 13.25 then
    raise exception 'Choose a location within Bengaluru.' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('hot', 'cool') then
    raise exception 'Choose a hot or cool spot.' using errcode = '22023';
  end if;
  if char_length(cleaned_note) > 280 then
    raise exception 'Keep the report note to 280 characters.' using errcode = '22023';
  end if;

  -- Keep the resident and request locks shared across report types and deployments.
  perform pg_advisory_xact_lock(313401, hashtext(resident_id::text));
  perform pg_advisory_xact_lock(313402, hashtext(p_id::text));
  select receipts.user_id, receipts.report_id into receipt_owner, receipt_report_id
    from public.hotspot_receipts as receipts where receipts.id = p_id;
  if receipt_owner is not null then
    if receipt_owner <> resident_id then
      raise exception 'This report ID is unavailable.' using errcode = '23505';
    end if;
    select * into submitted_report from public.hotspot_reports where id = receipt_report_id;
    if submitted_report.kind <> p_kind then
      raise exception 'This report ID is unavailable.' using errcode = '23505';
    end if;
    outcome := case when submitted_report.resolution_id is null then 'already_reported' else 'resolved' end;
    return jsonb_build_object('id', submitted_report.id, 'cell_id', submitted_report.cell_id,
      'created_at', submitted_report.created_at, 'status', outcome, 'kind', submitted_report.kind);
  end if;

  select count(*), count(*) filter (where receipts.created_at >= now() - interval '5 minutes')
    into day_count, burst_count
    from public.hotspot_receipts as receipts
    where receipts.user_id = resident_id and receipts.created_at >= now() - interval '1 day';
  if day_count >= 30 or burst_count >= 6 then
    raise exception 'Report limit reached. Try again later.' using errcode = 'P0001';
  end if;

  rounded_lng := round(p_lng, 6);
  rounded_lat := round(p_lat, 6);
  cell := least(274, floor((rounded_lng - 77.35) / 0.002)::integer)::text || ':'
    || least(274, floor((rounded_lat - 12.70) / 0.002)::integer)::text;
  if p_kind = 'hot' then
    -- Admin resolution takes this same lock for the affected hot reports.
    perform pg_advisory_xact_lock(313403, hashtext(cell));
  end if;

  select * into submitted_report from public.hotspot_reports
    where user_id = resident_id and cell_id = cell and kind = p_kind and resolution_id is null;
  if submitted_report.id is null then
    insert into public.hotspot_reports (id, user_id, cell_id, longitude, latitude, note, share_pin, kind)
      values (p_id, resident_id, cell,
        case when p_share_pin is null then rounded_lng else p_lng end,
        case when p_share_pin is null then rounded_lat else p_lat end,
        cleaned_note, p_share_pin is true, p_kind)
      returning * into submitted_report;
    outcome := 'created';
  else
    outcome := 'already_reported';
  end if;

  insert into public.hotspot_receipts (id, user_id, report_id) values (p_id, resident_id, submitted_report.id);
  return jsonb_build_object('id', submitted_report.id, 'cell_id', cell,
    'created_at', submitted_report.created_at, 'status', outcome, 'kind', submitted_report.kind);
end;
$$;

create or replace function public.hotspot_submit(
  p_id uuid, p_lng numeric, p_lat numeric, p_note text default ''
)
returns jsonb
language sql security definer set search_path = ''
as $$
  select public.hotspot_submit_report(p_id, p_lng, p_lat, p_note, null, 'hot') - 'kind';
$$;

create or replace function public.hotspot_submit(
  p_id uuid, p_lng numeric, p_lat numeric, p_note text, p_share_pin boolean
)
returns jsonb
language sql security definer set search_path = ''
as $$
  select public.hotspot_submit_report(p_id, p_lng, p_lat, p_note, coalesce(p_share_pin, false), 'hot') - 'kind';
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
  where reports.kind = 'hot' and reports.resolution_id is null
  group by reports.cell_id
  order by count(*) desc, reports.cell_id;
$$;

create or replace function public.hotspot_public_report_pins()
returns table (
  report_id uuid, cell_id text, latitude numeric, longitude numeric, reported_on date, precise boolean,
  kind text
)
language sql stable security definer set search_path = ''
as $$
  select reports.id, reports.cell_id,
    case when reports.share_pin then round(reports.latitude, 5)
      else 12.70 + (split_part(reports.cell_id, ':', 2)::integer + 0.5) * 0.002 end,
    case when reports.share_pin then round(reports.longitude, 5)
      else 77.35 + (split_part(reports.cell_id, ':', 1)::integer + 0.5) * 0.002 end,
    (reports.created_at at time zone 'Asia/Kolkata')::date, reports.share_pin, reports.kind
  from public.hotspot_reports as reports
  where reports.resolution_id is null
  order by reports.created_at desc, reports.id;
$$;

create or replace function public.hotspot_public_reports()
returns table (
  report_id uuid, cell_id text, latitude numeric, longitude numeric, reported_on date, precise boolean
)
language sql stable security definer set search_path = ''
as $$
  select reports.id, reports.cell_id,
    case when reports.share_pin then round(reports.latitude, 5)
      else 12.70 + (split_part(reports.cell_id, ':', 2)::integer + 0.5) * 0.002 end,
    case when reports.share_pin then round(reports.longitude, 5)
      else 77.35 + (split_part(reports.cell_id, ':', 1)::integer + 0.5) * 0.002 end,
    (reports.created_at at time zone 'Asia/Kolkata')::date, reports.share_pin
  from public.hotspot_reports as reports
  where reports.kind = 'hot' and reports.resolution_id is null
  order by reports.created_at desc, reports.id;
$$;

create or replace function public.hotspot_my_reports()
returns table (
  id uuid, cell_id text, latitude numeric, longitude numeric, note text, created_at timestamptz,
  resolved_at timestamptz, resolution_note text, kind text
)
language sql stable security definer set search_path = ''
as $$
  select reports.id, reports.cell_id, reports.latitude, reports.longitude, reports.note,
    reports.created_at, resolutions.created_at, resolutions.note, reports.kind
  from public.hotspot_reports as reports
  left join public.hotspot_resolutions as resolutions on resolutions.id = reports.resolution_id
  where reports.user_id = auth.uid()
  order by reports.created_at desc, reports.id;
$$;

create or replace function public.hotspot_mine()
returns table (
  id uuid, cell_id text, latitude numeric, longitude numeric, note text, created_at timestamptz,
  resolved_at timestamptz, resolution_note text
)
language sql stable security definer set search_path = ''
as $$
  select reports.id, reports.cell_id, reports.latitude, reports.longitude, reports.note,
    reports.created_at, reports.resolved_at, reports.resolution_note
  from public.hotspot_my_reports() as reports
  where reports.kind = 'hot'
  order by reports.created_at desc, reports.id;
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
    where cell_id = p_cell_id and kind = 'hot' and resolution_id is null;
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
      where cell_id = p_cell_id and kind = 'hot' and resolution_id is null
      returning user_id
  )
  insert into public.hotspot_inbox (resolution_id, user_id)
    select new_resolution_id, affected.user_id from affected;
  get diagnostics resolved_count = row_count;

  return jsonb_build_object('resolution_id', new_resolution_id, 'report_count', resolved_count);
end;
$$;

revoke all on function public.hotspot_submit_report(uuid, numeric, numeric, text, boolean, text),
  public.hotspot_public_report_pins(), public.hotspot_my_reports() from public, anon, authenticated;
grant execute on function public.hotspot_submit_report(uuid, numeric, numeric, text, boolean, text),
  public.hotspot_my_reports() to authenticated;
grant execute on function public.hotspot_public_report_pins() to anon, authenticated;

notify pgrst, 'reload schema';

commit;
