-- Staff-curated qualitative summaries for client historical results. Raw survey
-- comments stay in the existing secured response data and are never copied into
-- or returned by this client-facing summary workflow.
create table if not exists public.survey_result_themes (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.survey(id) on delete cascade,
  theme text not null check (char_length(btrim(theme)) between 1 and 160),
  summary text not null check (char_length(btrim(summary)) between 1 and 2000),
  published boolean not null default false,
  sort_order integer not null default 0 check (sort_order >= 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (survey_id, theme)
);

create index if not exists survey_result_themes_survey_idx
  on public.survey_result_themes (survey_id, published, sort_order, created_at);

create or replace function public.can_manage_result_themes()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.role in ('consultant', 'admin', 'superadmin', 'super_admin')
  );
$$;

alter table public.survey_result_themes enable row level security;

drop policy if exists survey_result_themes_staff_all
  on public.survey_result_themes;
create policy survey_result_themes_staff_all
on public.survey_result_themes
for all
to authenticated
using (public.can_manage_result_themes())
with check (public.can_manage_result_themes());

create or replace function public.save_survey_result_theme(
  p_id uuid,
  p_survey_id uuid,
  p_theme text,
  p_summary text,
  p_published boolean,
  p_sort_order integer default 0
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_id uuid;
begin
  if not public.can_manage_result_themes() then
    raise exception 'Staff access is required to manage result themes.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.survey as survey_record where survey_record.id = p_survey_id
  ) then
    raise exception 'The selected survey could not be found.' using errcode = '23503';
  end if;

  insert into public.survey_result_themes (
    id, survey_id, theme, summary, published, sort_order, created_by
  ) values (
    coalesce(p_id, gen_random_uuid()),
    p_survey_id,
    btrim(p_theme),
    btrim(p_summary),
    p_published,
    greatest(coalesce(p_sort_order, 0), 0),
    auth.uid()
  )
  on conflict (id) do update set
    theme = excluded.theme,
    summary = excluded.summary,
    published = excluded.published,
    sort_order = excluded.sort_order,
    updated_at = now()
  returning id into saved_id;

  return saved_id;
end;
$$;

create or replace function public.list_client_theme_summaries(
  p_organisation_id uuid default null
)
returns table (
  assessment_type text,
  survey_id uuid,
  survey_title text,
  assessment_date timestamptz,
  theme text,
  summary text,
  sort_order integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_role text;
begin
  select profile.role
  into caller_role
  from public.profiles as profile
  where profile.id = auth.uid();

  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if p_organisation_id is not null
    and coalesce(caller_role, '') not in ('superadmin', 'super_admin') then
    raise exception 'Super-admin access is required for organisation preview.'
      using errcode = '42501';
  end if;

  return query
  with eligible_surveys as (
    select survey_record.*
    from public.survey as survey_record
    where (
        (survey_record.assessment_type = 'culture'
          and survey_record.is_full_culture_assessment)
        or survey_record.assessment_type = '360'
      )
      and (
        survey_record.status = 'closed'
        or survey_record.live_end <= now()
      )
      and (
        (
          p_organisation_id is not null
          and caller_role in ('superadmin', 'super_admin')
          and survey_record.org_id = p_organisation_id
        )
        or (
          p_organisation_id is null
          and exists (
            select 1
            from public.survey_respondents as assignment
            where assignment.survey_id = survey_record.id
              and (
                assignment.user_id = auth.uid()
                or lower(assignment.email) = lower(auth.email())
              )
          )
        )
      )
  )
  select
    eligible.assessment_type,
    eligible.id,
    eligible.title,
    coalesce(eligible.live_end, eligible.live_start, eligible.created_at),
    result_theme.theme,
    result_theme.summary,
    result_theme.sort_order
  from eligible_surveys as eligible
  join public.survey_result_themes as result_theme
    on result_theme.survey_id = eligible.id
   and result_theme.published
  order by coalesce(eligible.live_end, eligible.live_start, eligible.created_at) desc nulls last,
    result_theme.sort_order,
    result_theme.theme;
end;
$$;

revoke all on public.survey_result_themes from anon;
grant select, insert, update, delete on public.survey_result_themes to authenticated;

revoke all on function public.can_manage_result_themes() from public;
revoke all on function public.can_manage_result_themes() from anon;
grant execute on function public.can_manage_result_themes() to authenticated;

revoke all on function public.save_survey_result_theme(uuid, uuid, text, text, boolean, integer) from public;
revoke all on function public.save_survey_result_theme(uuid, uuid, text, text, boolean, integer) from anon;
grant execute on function public.save_survey_result_theme(uuid, uuid, text, text, boolean, integer) to authenticated;

revoke all on function public.list_client_theme_summaries(uuid) from public;
revoke all on function public.list_client_theme_summaries(uuid) from anon;
grant execute on function public.list_client_theme_summaries(uuid) to authenticated;

comment on table public.survey_result_themes is
  'Staff-curated, publishable aggregate theme summaries for client historical results.';
comment on function public.list_client_theme_summaries(uuid) is
  'Returns published aggregate theme summaries for assigned client surveys or a super-admin preview organisation.';

notify pgrst, 'reload schema';
