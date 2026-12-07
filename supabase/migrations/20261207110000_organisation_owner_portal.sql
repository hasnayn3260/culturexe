-- CXW-28: organisation-owner / HR portal foundation.
-- Owners receive organisation-scoped operational summaries only. Raw answers,
-- respondent tokens and staff survey-management permissions remain excluded.

alter table public.organisations
  add column if not exists owner_profile_id uuid null
  references public.profiles(id) on delete set null;

create index if not exists organisations_owner_profile_idx
  on public.organisations (owner_profile_id)
  where owner_profile_id is not null;

create or replace function public.validate_organisation_owner_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_organisation_id uuid;
  v_owner_role text;
  v_owner_active boolean;
begin
  if new.owner_profile_id is null then
    return new;
  end if;

  select profile.org_id, profile.role, profile.active
  into v_owner_organisation_id, v_owner_role, v_owner_active
  from public.profiles as profile
  where profile.id = new.owner_profile_id;

  if v_owner_organisation_id is distinct from new.id
    or v_owner_role is distinct from 'organisation_owner'
    or v_owner_active is false
  then
    raise exception using
      errcode = 'P0001',
      message = 'CX003: The selected organisation owner must be an active organisation-owner account in this organisation.';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_organisation_owner_assignment
  on public.organisations;
create trigger validate_organisation_owner_assignment
before insert or update of id, owner_profile_id
on public.organisations
for each row
execute function public.validate_organisation_owner_assignment();

create or replace function public.require_my_organisation_owner_scope()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_organisation_id uuid;
begin
  if auth.role() <> 'authenticated' or auth.uid() is null then
    raise exception using
      errcode = 'P0001',
      message = 'CX001: Authentication is required.';
  end if;

  select organisation.id
  into v_organisation_id
  from public.profiles as profile
  join public.organisations as organisation
    on organisation.id = profile.org_id
   and organisation.owner_profile_id = profile.id
  where profile.id = auth.uid()
    and profile.role = 'organisation_owner'
    and profile.active is not false;

  if v_organisation_id is null then
    raise exception using
      errcode = 'P0001',
      message = 'CX003: Active organisation-owner access is required.';
  end if;

  return v_organisation_id;
end;
$$;

create or replace function public.get_my_organisation_owner_dashboard()
returns table (
  organisation_id uuid,
  organisation_name text,
  total_people bigint,
  active_people bigint,
  total_assessments bigint,
  live_assessments bigint,
  scheduled_assessments bigint,
  closed_assessments bigint,
  total_assignments bigint,
  started_assignments bigint,
  completed_assignments bigint,
  completion_rate numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_organisation_id uuid := public.require_my_organisation_owner_scope();
begin
  return query
  with people as (
    select
      count(*) filter (where profile.role <> 'superadmin')::bigint as total_people,
      count(*) filter (
        where profile.role <> 'superadmin'
          and profile.active is not false
      )::bigint as active_people
    from public.profiles as profile
    where profile.org_id = v_organisation_id
  ),
  assessments as (
    select
      count(*)::bigint as total_assessments,
      count(*) filter (
        where survey_record.status = 'live'
          or (
            survey_record.live_start is not null
            and survey_record.live_start <= now()
            and (survey_record.live_end is null or survey_record.live_end > now())
          )
      )::bigint as live_assessments,
      count(*) filter (
        where survey_record.status = 'scheduled'
          or (survey_record.live_start is not null and survey_record.live_start > now())
      )::bigint as scheduled_assessments,
      count(*) filter (
        where survey_record.status = 'closed'
          or (survey_record.live_end is not null and survey_record.live_end <= now())
      )::bigint as closed_assessments
    from public.survey as survey_record
    where survey_record.org_id = v_organisation_id
      and survey_record.archived_at is null
  ),
  participation as (
    select
      count(respondent.id)::bigint as total_assignments,
      count(respondent.id) filter (
        where respondent.started_at is not null
          or respondent.submitted_at is not null
      )::bigint as started_assignments,
      count(respondent.id) filter (
        where respondent.submitted_at is not null
      )::bigint as completed_assignments
    from public.survey as survey_record
    left join public.survey_respondents as respondent
      on respondent.survey_id = survey_record.id
    where survey_record.org_id = v_organisation_id
      and survey_record.archived_at is null
  )
  select
    organisation.id,
    organisation.name,
    people.total_people,
    people.active_people,
    assessments.total_assessments,
    assessments.live_assessments,
    assessments.scheduled_assessments,
    assessments.closed_assessments,
    participation.total_assignments,
    participation.started_assignments,
    participation.completed_assignments,
    case
      when participation.total_assignments = 0 then 0::numeric
      else round(
        participation.completed_assignments::numeric
        * 100
        / participation.total_assignments::numeric,
        1
      )
    end
  from public.organisations as organisation
  cross join people
  cross join assessments
  cross join participation
  where organisation.id = v_organisation_id;
end;
$$;

create or replace function public.list_my_organisation_people()
returns table (
  id uuid,
  full_name text,
  email text,
  active boolean,
  department text,
  branch text,
  location_site text,
  job_title text,
  "position" text,
  manager_name text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_organisation_id uuid := public.require_my_organisation_owner_scope();
begin
  return query
  select
    profile.id,
    profile.full_name,
    profile.email,
    coalesce(profile.active, true),
    profile.department,
    profile.branch,
    profile.location_site,
    profile.job_title,
    profile.position,
    manager.full_name,
    profile.created_at
  from public.profiles as profile
  left join public.profiles as manager on manager.id = profile.manager_id
  where profile.org_id = v_organisation_id
    and profile.role <> 'superadmin'
  order by profile.full_name nulls last, profile.email;
end;
$$;

create or replace function public.list_my_organisation_assessments()
returns table (
  id uuid,
  title text,
  assessment_type text,
  status text,
  live_start timestamptz,
  live_end timestamptz,
  assigned_count bigint,
  started_count bigint,
  completed_count bigint,
  completion_rate numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_organisation_id uuid := public.require_my_organisation_owner_scope();
begin
  return query
  select
    survey_record.id,
    survey_record.title,
    survey_record.assessment_type,
    survey_record.status,
    survey_record.live_start,
    survey_record.live_end,
    count(respondent.id)::bigint,
    count(respondent.id) filter (
      where respondent.started_at is not null
        or respondent.submitted_at is not null
    )::bigint,
    count(respondent.id) filter (
      where respondent.submitted_at is not null
    )::bigint,
    case
      when count(respondent.id) = 0 then 0::numeric
      else round(
        count(respondent.id) filter (
          where respondent.submitted_at is not null
        )::numeric * 100 / count(respondent.id)::numeric,
        1
      )
    end
  from public.survey as survey_record
  left join public.survey_respondents as respondent
    on respondent.survey_id = survey_record.id
  where survey_record.org_id = v_organisation_id
    and survey_record.archived_at is null
  group by survey_record.id
  order by survey_record.live_start desc nulls last, survey_record.created_at desc;
end;
$$;

create or replace function public.list_my_organisation_assessment_questions(
  p_survey_id uuid
)
returns table (
  id uuid,
  question_order integer,
  question_text text,
  question_type text,
  dimension text,
  hint text,
  options jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_organisation_id uuid := public.require_my_organisation_owner_scope();
begin
  if not exists (
    select 1
    from public.survey as survey_record
    where survey_record.id = p_survey_id
      and survey_record.org_id = v_organisation_id
      and survey_record.archived_at is null
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'CX004: This assessment is not available to your organisation.';
  end if;

  return query
  select
    question.id,
    question.order_num,
    question.text,
    question.question_type,
    question.dimension,
    question.hint,
    question.options
  from public.survey_questions as question
  where question.survey_id = p_survey_id
  order by question.order_num, question.id;
end;
$$;

create or replace function public.list_my_organisation_dimension_scores()
returns table (
  assessment_type text,
  survey_id uuid,
  survey_title text,
  assessment_date timestamptz,
  dimension text,
  score integer,
  response_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_organisation_id uuid := public.require_my_organisation_owner_scope();
begin
  return query
  with eligible_surveys as (
    select survey_record.*
    from public.survey as survey_record
    where survey_record.org_id = v_organisation_id
      and survey_record.archived_at is null
      and survey_record.analytics_excluded is not true
      and (
        survey_record.status = 'closed'
        or survey_record.live_end <= now()
      )
  ), scored_dimensions as (
    select
      eligible.assessment_type,
      eligible.id as survey_id,
      eligible.title as survey_title,
      coalesce(eligible.live_end, eligible.live_start, eligible.created_at) as assessment_date,
      coalesce(nullif(btrim(question.dimension), ''), 'Uncategorised') as dimension,
      round(((avg(answer.value::numeric) - 1) / 4) * 100)::integer as score,
      count(distinct response.respondent_id)::bigint as response_count
    from eligible_surveys as eligible
    join public.survey_questions as question
      on question.survey_id = eligible.id
     and lower(question.question_type) = 'likert'
    join public.survey_responses as response
      on response.survey_id = eligible.id
    cross join lateral jsonb_each_text(response.answers) as answer(key, value)
    where answer.key = question.id::text
      and answer.value ~ '^[1-5](\.0+)?$'
    group by
      eligible.assessment_type,
      eligible.id,
      eligible.title,
      eligible.live_end,
      eligible.live_start,
      eligible.created_at,
      coalesce(nullif(btrim(question.dimension), ''), 'Uncategorised')
  )
  select
    scored.assessment_type,
    scored.survey_id,
    scored.survey_title,
    scored.assessment_date,
    scored.dimension,
    scored.score,
    scored.response_count
  from scored_dimensions as scored
  where scored.response_count >= 5
  order by scored.assessment_date desc nulls last, scored.dimension;
end;
$$;

drop policy if exists organisations_owner_read_own on public.organisations;
create policy organisations_owner_read_own
on public.organisations
for select
to authenticated
using (
  owner_profile_id = auth.uid()
  and id = public.get_my_org()
  and public.get_my_role() = 'organisation_owner'
);

revoke all on function public.validate_organisation_owner_assignment() from public, anon, authenticated;
revoke all on function public.require_my_organisation_owner_scope() from public, anon;
revoke all on function public.get_my_organisation_owner_dashboard() from public, anon;
revoke all on function public.list_my_organisation_people() from public, anon;
revoke all on function public.list_my_organisation_assessments() from public, anon;
revoke all on function public.list_my_organisation_assessment_questions(uuid) from public, anon;
revoke all on function public.list_my_organisation_dimension_scores() from public, anon;

grant execute on function public.require_my_organisation_owner_scope() to authenticated, service_role;
grant execute on function public.get_my_organisation_owner_dashboard() to authenticated, service_role;
grant execute on function public.list_my_organisation_people() to authenticated, service_role;
grant execute on function public.list_my_organisation_assessments() to authenticated, service_role;
grant execute on function public.list_my_organisation_assessment_questions(uuid) to authenticated, service_role;
grant execute on function public.list_my_organisation_dimension_scores() to authenticated, service_role;
grant execute on function public.validate_organisation_owner_assignment() to service_role;

notify pgrst, 'reload schema';
