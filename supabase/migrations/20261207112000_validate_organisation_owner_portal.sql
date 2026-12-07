-- Validator for the CXW-28 organisation-owner portal foundation.
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'Organisation-owner functions exist'::text as check_name,
    (6 - count(*))::bigint as issue_count,
    'Expected the owner scope, dashboard, people, assessment, question and analytics functions.'::text as expectation
  from pg_proc
  where oid in (
    to_regprocedure('public.require_my_organisation_owner_scope()'),
    to_regprocedure('public.get_my_organisation_owner_dashboard()'),
    to_regprocedure('public.list_my_organisation_people()'),
    to_regprocedure('public.list_my_organisation_assessments()'),
    to_regprocedure('public.list_my_organisation_assessment_questions(uuid)'),
    to_regprocedure('public.list_my_organisation_dimension_scores()')
  )

  union all

  select
    'Organisation-owner functions are secured',
    count(*) filter (
      where not procedure.prosecdef
        or not (procedure.proconfig @> array['search_path=""'])
    )::bigint,
    'Expected every owner function to be SECURITY DEFINER with an empty fixed search path.'
  from pg_proc as procedure
  where procedure.oid in (
    to_regprocedure('public.require_my_organisation_owner_scope()'),
    to_regprocedure('public.get_my_organisation_owner_dashboard()'),
    to_regprocedure('public.list_my_organisation_people()'),
    to_regprocedure('public.list_my_organisation_assessments()'),
    to_regprocedure('public.list_my_organisation_assessment_questions(uuid)'),
    to_regprocedure('public.list_my_organisation_dimension_scores()')
  )

  union all

  select
    'Anonymous users cannot access owner functions',
    count(*) filter (
      where has_function_privilege('anon', procedure.oid, 'EXECUTE')
    )::bigint,
    'Organisation-owner data must require authentication.'
  from pg_proc as procedure
  where procedure.oid in (
    to_regprocedure('public.require_my_organisation_owner_scope()'),
    to_regprocedure('public.get_my_organisation_owner_dashboard()'),
    to_regprocedure('public.list_my_organisation_people()'),
    to_regprocedure('public.list_my_organisation_assessments()'),
    to_regprocedure('public.list_my_organisation_assessment_questions(uuid)'),
    to_regprocedure('public.list_my_organisation_dimension_scores()')
  )

  union all

  select
    'Organisation owner assignment is explicit and validated',
    case when exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'organisations'
        and column_name = 'owner_profile_id'
        and data_type = 'uuid'
    ) and exists (
      select 1
      from pg_trigger
      where tgrelid = 'public.organisations'::regclass
        and tgname = 'validate_organisation_owner_assignment'
        and not tgisinternal
    ) then 0 else 1 end,
    'Expected organisations.owner_profile_id and same-organisation role validation.'

  union all

  select
    'Owner assessment output is aggregate only',
    count(*)::bigint,
    'Assessment monitoring must not expose raw answers, tokens or respondent identities.'
  from information_schema.parameters
  where specific_schema = 'public'
    and specific_name like 'list_my_organisation_assessments_%'
    and parameter_name in ('answers', 'token', 'respondent_id', 'email', 'name')

  union all

  select
    'Owner analytics applies a privacy threshold',
    case when pg_get_functiondef(
      to_regprocedure('public.list_my_organisation_dimension_scores()')
    ) ilike '%response_count >= 5%'
    then 0 else 1 end,
    'Expected organisation analytics to suppress groups with fewer than five respondents.'

  union all

  select
    'Organisation owners use email MFA',
    case when
      pg_get_functiondef(to_regprocedure('public.client_email_mfa_verified()'))
        ilike '%organisation_owner%'
      and pg_get_functiondef(to_regprocedure('public.enforce_client_email_mfa()'))
        ilike '%organisation_owner%'
    then 0 else 1 end,
    'Expected organisation owners to use the existing email verification guard.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
