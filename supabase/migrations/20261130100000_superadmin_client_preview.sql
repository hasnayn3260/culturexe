-- Aggregate culture history for the organisation selected in the read-only
-- super-admin Client Portal Preview. This never returns respondent identities or
-- raw answers and cannot be executed anonymously.
create or replace function public.list_organisation_culture_score_history(
  p_organisation_id uuid
)
returns table (
  survey_id uuid,
  survey_title text,
  assessment_date timestamptz,
  score integer,
  response_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.role in ('superadmin', 'super_admin')
  ) then
    raise exception 'Super-admin access is required for organisation preview.'
      using errcode = '42501';
  end if;

  return query
  with eligible_surveys as (
    select survey_record.*
    from public.survey as survey_record
    where survey_record.org_id = p_organisation_id
      and survey_record.assessment_type = 'culture'
      and survey_record.is_full_culture_assessment
      and (
        survey_record.status = 'closed'
        or survey_record.live_end <= now()
      )
  ), scored_surveys as (
    select
      eligible.id as survey_id,
      eligible.title as survey_title,
      coalesce(eligible.live_end, eligible.live_start, eligible.created_at) as assessment_date,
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
    group by eligible.id, eligible.title, eligible.live_end,
      eligible.live_start, eligible.created_at
  )
  select
    scored.survey_id,
    scored.survey_title,
    scored.assessment_date,
    scored.score,
    scored.response_count
  from scored_surveys as scored
  order by scored.assessment_date desc nulls last
  limit 2;
end;
$$;

revoke all on function public.list_organisation_culture_score_history(uuid) from public;
revoke all on function public.list_organisation_culture_score_history(uuid) from anon;
grant execute on function public.list_organisation_culture_score_history(uuid) to authenticated;

comment on function public.list_organisation_culture_score_history(uuid) is
  'Returns aggregate culture history for the super-admin read-only organisation preview. No respondent identities or raw answers are exposed.';

notify pgrst, 'reload schema';
