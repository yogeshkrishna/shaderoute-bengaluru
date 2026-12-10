begin;

create table if not exists public.shade_reports (
  id uuid primary key,
  reporter uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('spot', 'route')),
  coordinates jsonb not null check (jsonb_typeof(coordinates) = 'array'),
  level smallint not null check (level between 1 and 3),
  category text not null check (char_length(category) between 1 and 50),
  title text not null check (char_length(title) between 1 and 90),
  note text not null default '' check (char_length(note) <= 400),
  observed_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists shade_reports_newest on public.shade_reports (created_at desc, id desc);
create index if not exists shade_reports_author_recent on public.shade_reports (reporter, created_at desc);

alter table public.shade_reports enable row level security;
revoke all on public.shade_reports from public, anon, authenticated;
grant select (id, kind, coordinates, level, category, title, note, observed_at, created_at)
  on public.shade_reports to anon, authenticated;

drop policy if exists read_published_shade_reports on public.shade_reports;
create policy read_published_shade_reports on public.shade_reports
  for select to anon, authenticated using (true);

create or replace function public.submit_shade_report(report jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid := auth.uid();
  report_id uuid;
  previous_author uuid;
  inserted_id uuid;
  report_kind text;
  report_level smallint;
  report_category text;
  report_title text;
  report_note text;
  report_observed_at timestamptz;
  report_points jsonb;
  point jsonb;
  prior_point jsonb;
  point_count integer;
  longitude numeric;
  latitude numeric;
  day_count integer;
  recent_count integer;
begin
  if author is null then
    raise exception 'Sign in before submitting a report.' using errcode = '42501';
  end if;
  if jsonb_typeof(report) is distinct from 'object' or octet_length(report::text) > 10000 then
    raise exception 'Invalid report.' using errcode = '22023';
  end if;

  report_id := (report->>'id')::uuid;
  if report_id is null then
    raise exception 'A report ID is required.' using errcode = '22023';
  end if;

  -- Serializes one reporter's attempts so simultaneous requests obey the same limit.
  perform pg_advisory_xact_lock(hashtextextended('shade-report:' || author::text, 0));
  select reporter into previous_author from public.shade_reports where id = report_id;
  if previous_author = author then
    return report_id;
  elsif previous_author is not null then
    raise exception 'This report ID is unavailable.' using errcode = '23505';
  end if;

  report_kind := report->>'kind';
  report_points := report->'coordinates';
  report_category := btrim(coalesce(report->>'category', ''));
  report_title := btrim(coalesce(report->>'title', ''));
  report_note := btrim(coalesce(report->>'note', ''));
  if report_kind is null or report_kind not in ('spot', 'route')
      or coalesce(report->>'level', '') !~ '^[123]$'
      or char_length(report_category) not between 1 and 50
      or char_length(report_title) not between 1 and 90
      or char_length(report_note) > 400 then
    raise exception 'Check the report details.' using errcode = '22023';
  end if;
  report_level := (report->>'level')::smallint;

  if jsonb_typeof(report_points) is distinct from 'array' then
    raise exception 'Choose a point or street stretch.' using errcode = '22023';
  end if;
  point_count := jsonb_array_length(report_points);
  if (report_kind = 'spot' and point_count <> 1)
      or (report_kind = 'route' and point_count not between 2 and 64) then
    raise exception 'Check the number of map points.' using errcode = '22023';
  end if;

  for point in select value from jsonb_array_elements(report_points) loop
    if jsonb_typeof(point) is distinct from 'array' then
      raise exception 'Invalid map point.' using errcode = '22023';
    end if;
    if jsonb_array_length(point) <> 2
        or jsonb_typeof(point->0) is distinct from 'number'
        or jsonb_typeof(point->1) is distinct from 'number' then
      raise exception 'Invalid map point.' using errcode = '22023';
    end if;

    longitude := (point->>0)::numeric;
    latitude := (point->>1)::numeric;
    if longitude not between 77.35 and 77.90 or latitude not between 12.70 and 13.25 then
      raise exception 'Choose a location within Bengaluru.' using errcode = '22023';
    end if;
    if prior_point = point then
      raise exception 'Separate consecutive route points.' using errcode = '22023';
    end if;
    prior_point := point;
  end loop;

  report_observed_at := coalesce((report->>'observedAt')::timestamptz, now());
  if not isfinite(report_observed_at) or report_observed_at > now() + interval '1 day'
      or report_observed_at < now() - interval '1 year' then
    raise exception 'Choose a valid observation time.' using errcode = '22023';
  end if;

  select count(*), count(*) filter (where created_at >= now() - interval '5 minutes')
    into day_count, recent_count
    from public.shade_reports
    where reporter = author and created_at >= now() - interval '1 day';
  if day_count >= 40 or recent_count >= 8 then
    raise exception 'Report limit reached. Try again later.' using errcode = 'P0001';
  end if;

  insert into public.shade_reports (
    id, reporter, kind, coordinates, level, category, title, note, observed_at
  ) values (
    report_id, author, report_kind, report_points, report_level, report_category, report_title,
    report_note, report_observed_at
  ) on conflict (id) do nothing returning id into inserted_id;

  if inserted_id is null then
    raise exception 'This report ID is unavailable.' using errcode = '23505';
  end if;
  return inserted_id;
end;
$$;

revoke all on function public.submit_shade_report(jsonb) from public, anon;
grant execute on function public.submit_shade_report(jsonb) to authenticated;

commit;
