-- Validator for 20261130102000_curated_result_themes.sql
-- Every returned row must report PASS with issue_count = 0.
with target_functions as (
  select p.oid, p.proname, p.prosecdef, p.proconfig, lower(p.prosrc) as source
  from pg_proc as p
  where p.oid in (
    to_regprocedure('public.can_manage_result_themes()'),
    to_regprocedure('public.save_survey_result_theme(uuid,uuid,text,text,boolean,integer)'),
    to_regprocedure('public.list_client_theme_summaries(uuid)')
  )
), checks as (
  select
    'Curated result theme table exists'::text as check_name,
    case when to_regclass('public.survey_result_themes') is null then 1 else 0 end::bigint as issue_count,
    'Expected the staff-curated survey_result_themes table.'::text as expectation

  union all

  select
    'Curated result theme functions exist',
    case when count(*) = 3 then 0 else 1 end,
    'Expected staff authorization, save and client-list functions.'
  from target_functions

  union all

  select
    'Curated result theme functions are secured',
    count(*) filter (
      where not prosecdef
        or not coalesce(proconfig @> array['search_path=""'], false)
    ),
    'Expected all theme functions to be SECURITY DEFINER with empty fixed search paths.'
  from target_functions

  union all

  select
    'Anonymous users have no curated theme access',
    case when
      has_table_privilege('anon', 'public.survey_result_themes', 'SELECT')
      or has_function_privilege('anon', 'public.can_manage_result_themes()', 'EXECUTE')
      or has_function_privilege(
        'anon',
        'public.save_survey_result_theme(uuid,uuid,text,text,boolean,integer)',
        'EXECUTE'
      )
      or has_function_privilege(
        'anon', 'public.list_client_theme_summaries(uuid)', 'EXECUTE'
      )
      then 1 else 0 end,
    'Expected authenticated access only.'

  union all

  select
    'Client theme summaries enforce assignment or preview scope',
    case when exists (
      select 1 from target_functions
      where proname = 'list_client_theme_summaries'
        and source like '%public.survey_respondents%'
        and source like '%assignment.user_id = auth.uid()%'
        and source like '%survey_record.org_id = p_organisation_id%'
        and source like '%superadmin%'
    ) then 0 else 1 end,
    'Expected assignment scope for clients and explicit organisation scope for super-admin preview.'

  union all

  select
    'Clients receive published summaries only',
    case when exists (
      select 1 from target_functions
      where proname = 'list_client_theme_summaries'
        and source like '%result_theme.published%'
    ) then 0 else 1 end,
    'Expected the client function to exclude staff drafts.'

  union all

  select
    'Curated client themes expose no raw response fields',
    case when exists (
      select 1
      from information_schema.parameters
      where specific_schema = 'public'
        and specific_name like 'list_client_theme_summaries\_%'
        and parameter_name in ('answers', 'answer', 'respondent_id', 'email', 'name')
    ) then 1 else 0 end,
    'The client function must return curated summaries without raw answers or identities.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
