-- Validator for 20261207114000_organisation_survey_review_comments.sql.
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'Survey review comment table exists'::text as check_name,
    case when to_regclass('public.survey_review_comments') is null then 1 else 0 end::bigint as issue_count,
    'Expected a separate review-comment ledger for organisation-owner questionnaire feedback.'::text as expectation

  union all

  select
    'Survey review comment functions exist',
    case when
      to_regprocedure('public.list_survey_review_comments(uuid)') is not null
      and to_regprocedure('public.add_survey_review_comment(uuid,uuid,text)') is not null
      and to_regprocedure('public.set_survey_review_comment_resolved(uuid,boolean)') is not null
    then 0 else 1 end,
    'Expected secured list, add and staff-resolution functions.'

  union all

  select
    'Survey review functions retain fixed security settings',
    case when (
      select count(*) from pg_proc
      where oid in (
        to_regprocedure('public.list_survey_review_comments(uuid)'),
        to_regprocedure('public.add_survey_review_comment(uuid,uuid,text)'),
        to_regprocedure('public.set_survey_review_comment_resolved(uuid,boolean)')
      ) and prosecdef and proconfig @> array['search_path=""']
    ) = 3 then 0 else 1 end,
    'Expected every review function to be SECURITY DEFINER with an empty fixed search path.'

  union all

  select
    'Anonymous users cannot access survey review functions',
    case when
      has_function_privilege('anon', 'public.list_survey_review_comments(uuid)', 'EXECUTE')
      or has_function_privilege('anon', 'public.add_survey_review_comment(uuid,uuid,text)', 'EXECUTE')
      or has_function_privilege('anon', 'public.set_survey_review_comment_resolved(uuid,boolean)', 'EXECUTE')
    then 1 else 0 end,
    'Questionnaire review comments must require authentication.'

  union all

  select
    'Review comments do not expose response data',
    case when exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'survey_review_comments'
        and column_name in ('answers', 'respondent_id', 'respondent_token', 'email')
    ) then 1 else 0 end,
    'The review ledger must contain feedback only, without survey answers or respondent identity.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;

