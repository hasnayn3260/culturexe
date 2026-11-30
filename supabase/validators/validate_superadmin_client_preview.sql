-- Validator for 20261130100000_superadmin_client_preview.sql
-- Every returned row must report PASS with issue_count = 0.
with target_function as (
  select
    p.oid,
    p.prosecdef,
    p.proconfig,
    lower(p.prosrc) as source
  from pg_proc as p
  where p.oid = to_regprocedure(
    'public.list_organisation_culture_score_history(uuid)'
  )
), checks as (
  select
    'Super-admin preview score function exists'::text as check_name,
    case when count(*) = 1 then 0 else 1 end::bigint as issue_count,
    'Expected public.list_organisation_culture_score_history(uuid) to exist.'::text as expectation
  from target_function

  union all

  select
    'Super-admin preview score function is secured',
    case when count(*) = 1
      and bool_and(prosecdef)
      and bool_and(coalesce(proconfig @> array['search_path=""'], false))
      then 0 else 1 end,
    'Expected SECURITY DEFINER with an empty fixed search path.'
  from target_function

  union all

  select
    'Super-admin preview requires an explicit organisation and role',
    case when count(*) = 1
      and bool_and(source like '%survey_record.org_id = p_organisation_id%')
      and bool_and(source like '%public.profiles%')
      and bool_and(source like '%superadmin%')
      then 0 else 1 end,
    'Expected organisation-scoped aggregation guarded by the signed-in super-admin profile.'
  from target_function

  union all

  select
    'Preview score execution excludes anonymous users',
    case when
      has_function_privilege(
        'authenticated',
        'public.list_organisation_culture_score_history(uuid)',
        'EXECUTE'
      )
      and not has_function_privilege(
        'anon',
        'public.list_organisation_culture_score_history(uuid)',
        'EXECUTE'
      )
      then 0 else 1 end,
    'Expected authenticated execution and no anonymous execution.'

  union all

  select
    'Preview score exposes aggregate columns only',
    case when exists (
      select 1
      from information_schema.parameters
      where specific_schema = 'public'
        and specific_name like 'list_organisation_culture_score_history\_%'
        and parameter_name in ('answers', 'respondent_id', 'email', 'name')
    ) then 1 else 0 end,
    'The preview function must not return raw answers or respondent identity fields.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
