-- Validator for 20261201100000_archive_surveys_and_templates.sql
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'Survey archive columns exist'::text as check_name,
    case when (
      select count(*)
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'survey'
        and column_name in ('archived_at', 'archived_by', 'analytics_excluded')
    ) = 3 then 0 else 1 end::bigint as issue_count,
    'Expected survey archive metadata and the analytics exclusion flag.'::text as expectation

  union all

  select
    'Template archive columns exist',
    case when (
      select count(*)
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'survey_templates'
        and column_name in ('archived_at', 'archived_by')
    ) = 2 then 0 else 1 end,
    'Expected reusable templates to support reversible archiving.'

  union all

  select
    'Analytics exclusion requires an archived survey',
    case when exists (
      select 1
      from pg_constraint
      where conrelid = 'public.survey'::regclass
        and conname = 'survey_analytics_excluded_requires_archive'
    ) then 0 else 1 end,
    'Expected test-stat exclusion to be valid only while a survey is archived.'

  union all

  select
    'Existing surveys remain current and included',
    count(*) filter (where archived_at is not null or analytics_excluded)::bigint,
    'The migration must not archive or exclude existing surveys automatically.'
  from public.survey

  union all

  select
    'Aggregate analytics honour archived-stat exclusions',
    count(*)::bigint,
    'Expected every existing aggregate survey function to filter analytics_excluded surveys.'
  from pg_proc
  where oid in (
    to_regprocedure('public.list_my_culture_score_history()'),
    to_regprocedure('public.list_organisation_culture_score_history(uuid)'),
    to_regprocedure('public.list_client_dimension_score_history(uuid)'),
    to_regprocedure('public.list_client_open_theme_history(uuid)'),
    to_regprocedure('public.list_client_theme_summaries(uuid)'),
    to_regprocedure('public.list_survey_engagement_funnel(uuid,uuid)')
  )
    and lower(pg_get_functiondef(oid)) not like '%analytics_excluded%'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
