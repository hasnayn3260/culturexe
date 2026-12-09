create table if not exists public.organisation_control_values (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  kind text not null check (kind in ('department', 'job_title')),
  value text not null check (length(btrim(value)) between 2 and 120),
  normalised_value text generated always as (lower(regexp_replace(btrim(value), '\s+', ' ', 'g'))) stored,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique (organisation_id, kind, normalised_value)
);

alter table public.organisation_control_values enable row level security;
revoke all on public.organisation_control_values from public, anon, authenticated;
grant all on public.organisation_control_values to service_role;

create or replace function public.touch_organisation_control_value()
returns trigger language plpgsql security definer set search_path = '' as $$
begin new.updated_at := now(); return new; end;
$$;
revoke all on function public.touch_organisation_control_value() from public, anon, authenticated;

drop trigger if exists organisation_control_values_touch on public.organisation_control_values;
create trigger organisation_control_values_touch before update on public.organisation_control_values
for each row execute function public.touch_organisation_control_value();

insert into public.organisation_control_values (organisation_id, kind, value)
select id, 'department', btrim(contact_department) from public.organisations where length(btrim(coalesce(contact_department, ''))) >= 2
on conflict do nothing;
insert into public.organisation_control_values (organisation_id, kind, value)
select id, 'job_title', btrim(contact_job_title) from public.organisations where length(btrim(coalesce(contact_job_title, ''))) >= 2
on conflict do nothing;
insert into public.organisation_control_values (organisation_id, kind, value)
select distinct org_id, 'department', btrim(department) from public.profiles where org_id is not null and length(btrim(coalesce(department, ''))) >= 2
on conflict do nothing;
insert into public.organisation_control_values (organisation_id, kind, value)
select distinct org_id, 'job_title', btrim(job_title) from public.profiles where org_id is not null and length(btrim(coalesce(job_title, ''))) >= 2
on conflict do nothing;

create or replace function public.sync_profile_control_values()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.org_id is not null and length(btrim(coalesce(new.department, ''))) >= 2 then
    insert into public.organisation_control_values (organisation_id, kind, value)
    values (new.org_id, 'department', btrim(new.department)) on conflict do nothing;
  end if;
  if new.org_id is not null and length(btrim(coalesce(new.job_title, ''))) >= 2 then
    insert into public.organisation_control_values (organisation_id, kind, value)
    values (new.org_id, 'job_title', btrim(new.job_title)) on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_profile_control_values() from public, anon, authenticated;
drop trigger if exists profiles_sync_control_values on public.profiles;
create trigger profiles_sync_control_values after insert or update on public.profiles
for each row execute function public.sync_profile_control_values();

create or replace function public.sync_organisation_control_values()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if length(btrim(coalesce(new.contact_department, ''))) >= 2 then
    insert into public.organisation_control_values (organisation_id, kind, value)
    values (new.id, 'department', btrim(new.contact_department)) on conflict do nothing;
  end if;
  if length(btrim(coalesce(new.contact_job_title, ''))) >= 2 then
    insert into public.organisation_control_values (organisation_id, kind, value)
    values (new.id, 'job_title', btrim(new.contact_job_title)) on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_organisation_control_values() from public, anon, authenticated;
drop trigger if exists organisations_sync_control_values on public.organisations;
create trigger organisations_sync_control_values after insert or update on public.organisations
for each row execute function public.sync_organisation_control_values();

