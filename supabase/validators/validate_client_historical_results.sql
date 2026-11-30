-- Validator for 20261130101000_client_historical_results.sql
-- Every returned row must report PASS with issue_count = 0.
with target_functions as (
  select
    p.oid,
    p.proname,
    p.prosecdef,
    p.proconfig,
    lower(p.prosrc) as source
  from pg_proc as p
  where p.oid in (
    to_regprocedure('public.list_client_dimension_score_history(uuid)'),
    to_regprocedure('public.list_client_open_theme_history(uuid)')
  )
), checks as (
  select
    'Historical result functions exist'::text as check_name,
    case when count(*) = 2 then 0 else 1 end::bigint as issue_count,
    'Expected secured dimension-score and open-theme aggregate functions.'::text as expectation
  from target_functions

  union all

  select
    'Historical result functions retain fixed security settings',
    count(*) filter (
      where not prosecdef
        or not coalesce(proconfig @> array['search_path=""'], false)
    ),
    'Expected both functions to be SECURITY DEFINER with empty fixed search paths.'
  from target_functions

  union all

  select
    'Historical results enforce assignment or super-admin organisation scope',
    case when count(*) = 2
      and bool_and(source like '%public.survey_respondents%')
      and bool_and(source like '%assignment.user_id = auth.uid()%')
      and bool_and(source like '%survey_record.org_id = p_organisation_id%')
      and bool_and(source like '%superadmin%')
      then 0 else 1 end,
    'Expected client assignment scope and explicit super-admin preview organisation scope.'
  from target_functions

  union all

  select
    'Historical results separate Culture and 360 assessments',
    case when count(*) = 2
      and bool_and(source like '%assessment_type%')
      and bool_and(source like '%culture%')
      and bool_and(source like '%360%')
      then 0 else 1 end,
    'Expected assessment types in aggregate output so Culture and 360 remain separate.'
  from target_functions

  union all

  select
    'Historical result execution excludes anonymous users',
    case when
      has_function_privilege(
        'authenticated', 'public.list_client_dimension_score_history(uuid)', 'EXECUTE'
      )
      and has_function_privilege(
        'authenticated', 'public.list_client_open_theme_history(uuid)', 'EXECUTE'
      )
      and not has_function_privilege(
        'anon', 'public.list_client_dimension_score_history(uuid)', 'EXECUTE'
      )
      and not has_function_privilege(
        'anon', 'public.list_client_open_theme_history(uuid)', 'EXECUTE'
      )
      then 0 else 1 end,
    'Expected authenticated execution and no anonymous execution.'

  union all

  select
    'Historical results expose aggregate columns only',
    case when exists (
      select 1
      from information_schema.parameters
      where specific_schema = 'public'
        and (
          specific_name like 'list_client_dimension_score_history\_%'
          or specific_name like 'list_client_open_theme_history\_%'
        )
        and parameter_name in ('answers', 'answer', 'respondent_id', 'email', 'name')
    ) then 1 else 0 end,
    'Functions must not return raw answers or respondent identity fields.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
