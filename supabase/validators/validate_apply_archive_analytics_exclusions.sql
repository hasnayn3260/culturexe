-- Validator for 20261201101000_apply_archive_analytics_exclusions.sql
-- Every returned row must report PASS with issue_count = 0.

with expected(signature) as (
  values
    ('public.list_my_culture_score_history()'),
    ('public.list_organisation_culture_score_history(uuid)'),
    ('public.list_client_dimension_score_history(uuid)'),
    ('public.list_client_open_theme_history(uuid)'),
    ('public.list_client_theme_summaries(uuid)'),
    ('public.list_survey_engagement_funnel(uuid,uuid)')
), checks as (
  select
    'All aggregate analytics honour archived-stat exclusions'::text as check_name,
    count(*) filter (
      where to_regprocedure(expected.signature) is null
        or lower(pg_get_functiondef(to_regprocedure(expected.signature)))
          not like '%analytics_excluded%'
    )::bigint as issue_count,
    'Expected all six aggregate functions to filter analytics_excluded surveys.'::text as expectation
  from expected
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks;

