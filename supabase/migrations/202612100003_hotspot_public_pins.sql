begin;

alter table public.hotspot_reports
  add column if not exists share_pin boolean not null default false,
  alter column longitude type numeric,
  alter column latitude type numeric;

create index if not exists hotspot_active_reports_by_date
  on public.hotspot_reports (created_at desc, id) where resolution_id is null;

-- Old clients keep the four-argument RPC and its area-only disclosure. The
-- existing submission's transaction locks also cover writing the original pin.
-- The cell and its resolution history retain the same grouping rules.
create or replace function public.hotspot_submit(
  p_id uuid, p_lng numeric, p_lat numeric, p_note text, p_share_pin boolean
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  outcome jsonb;
begin
  outcome := public.hotspot_submit(p_id, p_lng, p_lat, p_note);

  if outcome->>'status' = 'created' and (outcome->>'id')::uuid = p_id then
    update public.hotspot_reports
      set longitude = p_lng, latitude = p_lat, share_pin = p_share_pin is true
      where id = p_id and user_id = auth.uid() and resolution_id is null;
  end if;

  return outcome;
end;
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
    (reports.created_at at time zone 'Asia/Kolkata')::date,
    reports.share_pin
  from public.hotspot_reports as reports
  where reports.resolution_id is null
  order by reports.created_at desc, reports.id;
$$;

revoke all on function public.hotspot_submit(uuid, numeric, numeric, text, boolean),
  public.hotspot_public_reports() from public, anon, authenticated;
grant execute on function public.hotspot_submit(uuid, numeric, numeric, text, boolean) to authenticated;
grant execute on function public.hotspot_public_reports() to anon, authenticated;

commit;
