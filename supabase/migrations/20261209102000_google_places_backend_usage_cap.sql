-- Server-side Google Places usage gate. The browser cannot read this ledger or
-- invoke the reservation function. A single atomic counter covers every Places
-- request, keeping total upstream traffic below the configured monthly limit.

create table if not exists public.google_places_monthly_usage (
  period_start date primary key,
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now()
);

alter table public.google_places_monthly_usage enable row level security;
revoke all on table public.google_places_monthly_usage from public, anon, authenticated;
grant all on table public.google_places_monthly_usage to service_role;

create or replace function public.reserve_google_places_request(
  p_monthly_limit integer default 9000
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_period_start date := date_trunc('month', timezone('utc', now()))::date;
  v_limit integer := greatest(1, least(coalesce(p_monthly_limit, 9000), 9300));
  v_reserved boolean;
begin
  insert into public.google_places_monthly_usage as usage_record (
    period_start,
    request_count,
    updated_at
  ) values (
    v_period_start,
    1,
    now()
  )
  on conflict (period_start) do update
    set request_count = usage_record.request_count + 1,
        updated_at = now()
    where usage_record.request_count < v_limit
  returning true into v_reserved;

  return coalesce(v_reserved, false);
end;
$$;

revoke all on function public.reserve_google_places_request(integer)
  from public, anon, authenticated;
grant execute on function public.reserve_google_places_request(integer)
  to service_role;
