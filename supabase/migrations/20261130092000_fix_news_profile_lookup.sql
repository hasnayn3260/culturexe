-- Forward-only repair for news functions created with an empty search path.
-- Read the signed-in profile through a schema-qualified table rather than the
-- older get_my_role/get_my_org helpers, whose bodies contain unqualified names.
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

revoke all on function public.can_read_news_update(uuid) from public;
revoke all on function public.can_read_news_update(uuid) from anon;
grant execute on function public.can_read_news_update(uuid) to authenticated;

revoke all on function public.save_news_update(uuid, text, text, text, boolean, uuid[]) from public;
revoke all on function public.save_news_update(uuid, text, text, text, boolean, uuid[]) from anon;
grant execute on function public.save_news_update(uuid, text, text, text, boolean, uuid[]) to authenticated;

notify pgrst, 'reload schema';
