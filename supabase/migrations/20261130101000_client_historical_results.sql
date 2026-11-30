-- Aggregate historical client results. Clients are limited to surveys they were
-- explicitly assigned; super admins may supply an organisation only for the
-- read-only Client Portal Preview. Raw answers and identities are never returned.
create or replace function public.list_client_dimension_score_history(
  p_organisation_id uuid default null
)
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
  group by eligible.assessment_type, eligible.id, eligible.title,
    eligible.live_end, eligible.live_start, eligible.created_at,
    coalesce(nullif(btrim(question.dimension), ''), 'Uncategorised')
  order by coalesce(eligible.live_end, eligible.live_start, eligible.created_at) desc nulls last,
    coalesce(nullif(btrim(question.dimension), ''), 'Uncategorised');
end;
$$;

create or replace function public.list_client_open_theme_history(
  p_organisation_id uuid default null
)
returns table (
  assessment_type text,
  survey_id uuid,
  survey_title text,
  assessment_date timestamptz,
  theme text,
  prompt_count bigint,
  response_count bigint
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
    eligible.id as survey_id,
    eligible.title as survey_title,
    coalesce(eligible.live_end, eligible.live_start, eligible.created_at) as assessment_date,
    coalesce(nullif(btrim(question.dimension), ''), 'General feedback') as theme,
    count(distinct question.id)::bigint as prompt_count,
    count(distinct response.respondent_id)::bigint as response_count
  from eligible_surveys as eligible
  join public.survey_questions as question
    on question.survey_id = eligible.id
   and lower(question.question_type) in ('short_text', 'long_text', 'text')
  join public.survey_responses as response
    on response.survey_id = eligible.id
  cross join lateral jsonb_each_text(response.answers) as answer(key, value)
  where answer.key = question.id::text
    and btrim(answer.value) <> ''
  group by eligible.assessment_type, eligible.id, eligible.title,
    eligible.live_end, eligible.live_start, eligible.created_at,
    coalesce(nullif(btrim(question.dimension), ''), 'General feedback')
  order by coalesce(eligible.live_end, eligible.live_start, eligible.created_at) desc nulls last,
    coalesce(nullif(btrim(question.dimension), ''), 'General feedback');
end;
$$;

revoke all on function public.list_client_dimension_score_history(uuid) from public;
revoke all on function public.list_client_dimension_score_history(uuid) from anon;
grant execute on function public.list_client_dimension_score_history(uuid) to authenticated;

revoke all on function public.list_client_open_theme_history(uuid) from public;
revoke all on function public.list_client_open_theme_history(uuid) from anon;
grant execute on function public.list_client_open_theme_history(uuid) to authenticated;

comment on function public.list_client_dimension_score_history(uuid) is
  'Returns assignment-scoped client or super-admin-preview aggregate dimension scores for closed Culture and 360 assessments.';
comment on function public.list_client_open_theme_history(uuid) is
  'Returns aggregate configured open-response theme coverage without comment text or respondent identities.';

notify pgrst, 'reload schema';
