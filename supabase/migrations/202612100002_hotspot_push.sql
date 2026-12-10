begin;

create table if not exists public.hotspot_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 2048),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_secret text not null check (auth_secret ~ '^[A-Za-z0-9_-]{22}$'),
  created_at timestamptz not null default now()
);

create index if not exists hotspot_push_subscriptions_user_idx
  on public.hotspot_push_subscriptions (user_id);

create table if not exists public.hotspot_push_jobs (
  id bigint generated always as identity primary key,
  resolution_id uuid not null references public.hotspot_resolutions(id) on delete cascade,
  inbox_id uuid not null references public.hotspot_inbox(id) on delete cascade,
  subscription_id uuid not null references public.hotspot_push_subscriptions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  lease_token uuid,
  lease_until timestamptz,
  queued_at timestamptz not null default now(),
  available_at timestamptz not null default now(),
  attempts integer not null default 0,
  sent_at timestamptz,
  discarded_at timestamptz,
  unique (inbox_id, subscription_id)
);

create index if not exists hotspot_push_jobs_pending_idx
  on public.hotspot_push_jobs (resolution_id, available_at, id)
  where sent_at is null and discarded_at is null;

alter table public.hotspot_push_subscriptions enable row level security;
alter table public.hotspot_push_jobs enable row level security;
revoke all on public.hotspot_push_subscriptions, public.hotspot_push_jobs from public, anon, authenticated;

create or replace function public.hotspot_register_push(p_endpoint text, p_p256dh text, p_auth text)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Sign in to enable alerts.' using errcode = '42501';
  end if;

  if p_endpoint is null or char_length(p_endpoint) > 2048 or p_endpoint !~
      '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([A-Za-z0-9-]+\.)*push\.apple\.com|([A-Za-z0-9-]+\.)+notify\.windows\.com)/[^[:space:]]+$'
      or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{87}$'
      or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'Unsupported or invalid device notification subscription.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('hotspot-push:' || caller::text, 0));
  if (select count(*) from public.hotspot_push_subscriptions where user_id = caller) >= 10
     and not exists (select 1 from public.hotspot_push_subscriptions where user_id = caller and endpoint = p_endpoint) then
    raise exception 'Too many notification devices for this account.' using errcode = '23514';
  end if;

  insert into public.hotspot_push_subscriptions as previous (user_id, endpoint, p256dh, auth_secret)
    values (caller, p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update
    set user_id = caller, p256dh = excluded.p256dh, auth_secret = excluded.auth_secret,
        created_at = case when previous.user_id = caller then previous.created_at else now() end
    where previous.user_id = caller or (previous.p256dh = excluded.p256dh and previous.auth_secret = excluded.auth_secret);

  if not found then
    raise exception 'Could not attach this device to the current account.' using errcode = '42501';
  end if;
  return true;
end;
$$;

create or replace function public.hotspot_push_is_registered(p_endpoint text)
returns boolean
language sql stable security definer set search_path = pg_catalog, public
as $$
  select exists (select 1 from public.hotspot_push_subscriptions where endpoint = p_endpoint and user_id = auth.uid());
$$;

create or replace function public.hotspot_unregister_push(p_endpoint text)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  delete from public.hotspot_push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
  return found;
end;
$$;

create or replace function public.hotspot_queue_resolution_push()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  insert into public.hotspot_push_jobs (resolution_id, inbox_id, subscription_id, user_id)
  select new.resolution_id, new.id, subscription.id, new.user_id
  from public.hotspot_push_subscriptions subscription
  where subscription.user_id = new.user_id
  on conflict (inbox_id, subscription_id) do nothing;
  return new;
end;
$$;

drop trigger if exists hotspot_queue_resolution_push on public.hotspot_inbox;
create trigger hotspot_queue_resolution_push
after insert on public.hotspot_inbox for each row execute function public.hotspot_queue_resolution_push();

create or replace function public.hotspot_claim_resolution_push(p_resolution_id uuid, p_lease_token uuid)
returns table (job_id bigint, endpoint text, p256dh text, auth_secret text)
language sql security definer set search_path = pg_catalog, public
as $$
  with ready as (
    select job.id
    from public.hotspot_push_jobs job
    join public.hotspot_push_subscriptions subscription on subscription.id = job.subscription_id
      and subscription.user_id = job.user_id and subscription.created_at <= job.queued_at
    where job.resolution_id = p_resolution_id and job.sent_at is null and job.discarded_at is null
      and job.available_at <= now() and (job.lease_until is null or job.lease_until <= now())
      and p_lease_token is not null
    order by job.id
    limit 24 for update of job skip locked
  ), claimed as (
    update public.hotspot_push_jobs job
    set lease_token = p_lease_token, lease_until = now() + interval '90 seconds', attempts = job.attempts + 1
    from ready where job.id = ready.id returning job.id, job.subscription_id, job.user_id
  )
  select claimed.id, subscription.endpoint, subscription.p256dh, subscription.auth_secret
  from claimed
  join public.hotspot_push_subscriptions subscription on subscription.id = claimed.subscription_id
    and subscription.user_id = claimed.user_id;
$$;

create or replace function public.hotspot_finish_resolution_push(p_job_id bigint, p_lease_token uuid, p_result text)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  job public.hotspot_push_jobs%rowtype;
begin
  if p_result is null or p_result not in ('sent', 'expired', 'retry', 'discarded') then
    raise exception 'Invalid delivery result.' using errcode = '22023';
  end if;
  select * into job from public.hotspot_push_jobs where id = p_job_id and lease_token = p_lease_token for update;
  if not found then return false; end if;

  if p_result = 'expired' then
    delete from public.hotspot_push_subscriptions where id = job.subscription_id and user_id = job.user_id;
  end if;

  update public.hotspot_push_jobs
  set sent_at = case when p_result = 'sent' then now() end,
      discarded_at = case when p_result in ('expired', 'discarded') then now() end,
      available_at = case when p_result = 'retry' then now() + least(job.attempts, 10) * interval '15 seconds' else job.available_at end,
      lease_token = null, lease_until = null
  where id = p_job_id;
  return true;
end;
$$;

create or replace function public.hotspot_resolution_push_counts(p_resolution_id uuid)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public
as $$
  select jsonb_build_object('pending', count(*), 'ready', count(*) filter (
    where job.available_at <= now() and (job.lease_until is null or job.lease_until <= now())
  ))
  from public.hotspot_push_jobs job
  join public.hotspot_push_subscriptions subscription on subscription.id = job.subscription_id
    and subscription.user_id = job.user_id and subscription.created_at <= job.queued_at
  where job.resolution_id = p_resolution_id and job.sent_at is null and job.discarded_at is null;
$$;

create or replace function public.hotspot_push_retryable_resolutions()
returns table (resolution_id uuid, cell_id text, resolved_at timestamptz, pending bigint)
language sql stable security definer set search_path = pg_catalog, public
as $$
  select resolution.id, resolution.cell_id, resolution.created_at, count(*)
  from public.hotspot_resolutions resolution
  join public.hotspot_push_jobs job on job.resolution_id = resolution.id
  join public.hotspot_push_subscriptions subscription on subscription.id = job.subscription_id
    and subscription.user_id = job.user_id and subscription.created_at <= job.queued_at
  where public.hotspot_is_admin() and job.sent_at is null and job.discarded_at is null
  group by resolution.id
  order by resolution.created_at desc
  limit 50;
$$;

revoke all on function public.hotspot_register_push(text, text, text), public.hotspot_push_is_registered(text),
  public.hotspot_unregister_push(text), public.hotspot_push_retryable_resolutions(), public.hotspot_queue_resolution_push() from public, anon, authenticated;
grant execute on function public.hotspot_register_push(text, text, text), public.hotspot_push_is_registered(text),
  public.hotspot_unregister_push(text), public.hotspot_push_retryable_resolutions() to authenticated;

revoke all on function public.hotspot_claim_resolution_push(uuid, uuid),
  public.hotspot_finish_resolution_push(bigint, uuid, text), public.hotspot_resolution_push_counts(uuid)
  from public, anon, authenticated;
grant execute on function public.hotspot_claim_resolution_push(uuid, uuid),
  public.hotspot_finish_resolution_push(bigint, uuid, text), public.hotspot_resolution_push_counts(uuid)
  to service_role;

commit;
