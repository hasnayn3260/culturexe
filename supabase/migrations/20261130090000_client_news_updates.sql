-- Organisation-targeted client news with per-user read tracking.
create table if not exists public.news_updates (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  summary text not null check (char_length(btrim(summary)) between 1 and 500),
  body text not null check (char_length(btrim(body)) between 1 and 20000),
  published boolean not null default false,
  published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint news_updates_publication_date_check check (
    not published or published_at is not null
  )
);

create table if not exists public.news_update_organisations (
  news_update_id uuid not null references public.news_updates(id) on delete cascade,
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (news_update_id, organisation_id)
);

create table if not exists public.news_update_views (
  news_update_id uuid not null references public.news_updates(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (news_update_id, user_id)
);

create index if not exists news_updates_published_at_idx
  on public.news_updates (published, published_at desc);
create index if not exists news_update_organisations_org_idx
  on public.news_update_organisations (organisation_id, news_update_id);
create index if not exists news_update_views_user_idx
  on public.news_update_views (user_id, viewed_at desc);

create or replace function public.can_read_news_update(p_news_update_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.news_updates as update_record
    join public.news_update_organisations as target
      on target.news_update_id = update_record.id
    where update_record.id = p_news_update_id
      and update_record.published
      and update_record.published_at <= now()
      and target.organisation_id = (
        select profile.org_id
        from public.profiles as profile
        where profile.id = auth.uid()
      )
  );
$$;

create or replace function public.save_news_update(
  p_id uuid,
  p_title text,
  p_summary text,
  p_body text,
  p_published boolean,
  p_organisation_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_id uuid;
  existing_published boolean := false;
  existing_published_at timestamptz;
begin
  if coalesce((
    select profile.role
    from public.profiles as profile
    where profile.id = auth.uid()
  ), '') not in ('consultant', 'admin', 'superadmin') then
    raise exception 'You do not have permission to manage news updates.' using errcode = '42501';
  end if;

  if coalesce(cardinality(p_organisation_ids), 0) = 0 then
    raise exception 'Select at least one organisation.' using errcode = '23514';
  end if;

  if p_id is not null then
    select published, published_at
    into existing_published, existing_published_at
    from public.news_updates
    where id = p_id;
  end if;

  insert into public.news_updates (
    id, title, summary, body, published, published_at, created_by
  ) values (
    coalesce(p_id, gen_random_uuid()),
    btrim(p_title),
    btrim(p_summary),
    btrim(p_body),
    p_published,
    case
      when p_published and existing_published then existing_published_at
      when p_published then now()
      else null
    end,
    auth.uid()
  )
  on conflict (id) do update set
    title = excluded.title,
    summary = excluded.summary,
    body = excluded.body,
    published = excluded.published,
    published_at = excluded.published_at,
    updated_at = now()
  returning id into saved_id;

  delete from public.news_update_organisations
  where news_update_id = saved_id;

  insert into public.news_update_organisations (
    news_update_id, organisation_id
  )
  select saved_id, organisation_id
  from unnest(p_organisation_ids) as organisation_id
  where organisation_id is not null
  group by organisation_id;

  return saved_id;
end;
$$;

alter table public.news_updates enable row level security;
alter table public.news_update_organisations enable row level security;
alter table public.news_update_views enable row level security;

drop policy if exists news_updates_staff_all on public.news_updates;
create policy news_updates_staff_all
on public.news_updates
for all
to authenticated
using (public.get_my_role() = any (array['consultant', 'admin', 'superadmin']))
with check (public.get_my_role() = any (array['consultant', 'admin', 'superadmin']));

drop policy if exists news_updates_client_read on public.news_updates;
create policy news_updates_client_read
on public.news_updates
for select
to authenticated
using (
  public.can_read_news_update(id)
);

drop policy if exists news_update_organisations_staff_all
  on public.news_update_organisations;
create policy news_update_organisations_staff_all
on public.news_update_organisations
for all
to authenticated
using (public.get_my_role() = any (array['consultant', 'admin', 'superadmin']))
with check (public.get_my_role() = any (array['consultant', 'admin', 'superadmin']));

drop policy if exists news_update_organisations_client_read
  on public.news_update_organisations;
create policy news_update_organisations_client_read
on public.news_update_organisations
for select
to authenticated
using (
  public.can_read_news_update(news_update_id)
);

drop policy if exists news_update_views_staff_read on public.news_update_views;
create policy news_update_views_staff_read
on public.news_update_views
for select
to authenticated
using (public.get_my_role() = any (array['consultant', 'admin', 'superadmin']));

drop policy if exists news_update_views_own_read on public.news_update_views;
create policy news_update_views_own_read
on public.news_update_views
for select
to authenticated
using (user_id = auth.uid());

drop policy if exists news_update_views_own_insert on public.news_update_views;
create policy news_update_views_own_insert
on public.news_update_views
for insert
to authenticated
with check (
  user_id = auth.uid()
  and public.can_read_news_update(news_update_id)
);

drop policy if exists news_update_views_own_update on public.news_update_views;
create policy news_update_views_own_update
on public.news_update_views
for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

revoke all on public.news_updates from anon;
revoke all on public.news_update_organisations from anon;
revoke all on public.news_update_views from anon;
grant select, insert, update, delete on public.news_updates to authenticated;
grant select, insert, update, delete on public.news_update_organisations to authenticated;
grant select, insert, update on public.news_update_views to authenticated;
revoke all on function public.can_read_news_update(uuid) from public;
revoke all on function public.can_read_news_update(uuid) from anon;
grant execute on function public.can_read_news_update(uuid) to authenticated;
revoke all on function public.save_news_update(uuid, text, text, text, boolean, uuid[]) from public;
revoke all on function public.save_news_update(uuid, text, text, text, boolean, uuid[]) from anon;
grant execute on function public.save_news_update(uuid, text, text, text, boolean, uuid[]) to authenticated;

comment on table public.news_updates is
  'Client-facing announcements managed by AIA consultants and administrators.';
comment on table public.news_update_organisations is
  'Organisation audiences for client-facing announcements.';
comment on table public.news_update_views is
  'Per-user announcement read receipts used for unread notification counts.';
