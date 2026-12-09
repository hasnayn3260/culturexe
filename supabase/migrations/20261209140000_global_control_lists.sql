-- Departments and job titles are shared vocabulary across CultureXe.
-- Consolidate the earlier organisation-scoped rows without losing values.
create table if not exists public.control_values (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('department', 'job_title')),
  value text not null check (length(btrim(value)) between 2 and 120),
  normalised_value text generated always as (lower(regexp_replace(btrim(value), '\s+', ' ', 'g'))) stored,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique (kind, normalised_value)
);

with source_values as (
  select kind, value, active, created_at, updated_at, updated_by
  from public.organisation_control_values
  union all
  select 'department', btrim(contact_department), true, now(), now(), null::uuid
  from public.organisations
  where length(btrim(coalesce(contact_department, ''))) >= 2
  union all
  select 'job_title', btrim(contact_job_title), true, now(), now(), null::uuid
  from public.organisations
  where length(btrim(coalesce(contact_job_title, ''))) >= 2
  union all
  select 'department', btrim(department), true, now(), now(), null::uuid
  from public.profiles
  where length(btrim(coalesce(department, ''))) >= 2
  union all
  select 'job_title', btrim(job_title), true, now(), now(), null::uuid
  from public.profiles
  where length(btrim(coalesce(job_title, ''))) >= 2
), ranked_values as (
  select *, row_number() over (
    partition by kind, lower(regexp_replace(btrim(value), '\s+', ' ', 'g'))
    order by active desc, updated_at desc, created_at desc
  ) as value_rank
  from source_values
)
insert into public.control_values (kind, value, active, created_at, updated_at, updated_by)
select kind, value, active, created_at, updated_at, updated_by
from ranked_values
where value_rank = 1
on conflict (kind, normalised_value) do update
set active = excluded.active,
    updated_at = greatest(public.control_values.updated_at, excluded.updated_at);

alter table public.control_values enable row level security;
revoke all on public.control_values from public, anon, authenticated;
grant all on public.control_values to service_role;

create or replace function public.touch_control_value()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.touch_control_value() from public, anon, authenticated;
grant execute on function public.touch_control_value() to service_role;

drop trigger if exists control_values_touch on public.control_values;
create trigger control_values_touch before update on public.control_values
for each row execute function public.touch_control_value();

create or replace function public.sync_profile_control_values()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if length(btrim(coalesce(new.department, ''))) >= 2 then
    insert into public.control_values (kind, value)
    values ('department', btrim(new.department))
    on conflict (kind, normalised_value) do update set active = true;
  end if;
  if length(btrim(coalesce(new.job_title, ''))) >= 2 then
    insert into public.control_values (kind, value)
    values ('job_title', btrim(new.job_title))
    on conflict (kind, normalised_value) do update set active = true;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_profile_control_values() from public, anon, authenticated;
grant execute on function public.sync_profile_control_values() to service_role;

create or replace function public.sync_organisation_control_values()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if length(btrim(coalesce(new.contact_department, ''))) >= 2 then
    insert into public.control_values (kind, value)
    values ('department', btrim(new.contact_department))
    on conflict (kind, normalised_value) do update set active = true;
  end if;
  if length(btrim(coalesce(new.contact_job_title, ''))) >= 2 then
    insert into public.control_values (kind, value)
    values ('job_title', btrim(new.contact_job_title))
    on conflict (kind, normalised_value) do update set active = true;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_organisation_control_values() from public, anon, authenticated;
grant execute on function public.sync_organisation_control_values() to service_role;

drop table public.organisation_control_values;
drop function if exists public.touch_organisation_control_value();

