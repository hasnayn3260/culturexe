-- Validator for 20261130092000_fix_news_profile_lookup.sql
-- Every returned row must report PASS with issue_count = 0.
with functions as (
  select
    p.oid,
    p.proname,
    p.prosecdef,
    p.proconfig,
    lower(p.prosrc) as source
  from pg_proc as p
  where p.oid in (
    to_regprocedure('public.can_read_news_update(uuid)'),
    to_regprocedure('public.save_news_update(uuid,text,text,text,boolean,uuid[])')
  )
), checks as (
  select
    'News functions use qualified profile lookups'::text as check_name,
    case when count(*) = 2
      and bool_and(source like '%public.profiles%')
      and bool_and(source not like '%get_my_role%')
      and bool_and(source not like '%get_my_org%')
      then 0 else 1 end::bigint as issue_count,
    'Expected both news functions to query public.profiles without search-path-dependent helpers.'::text as expectation
  from functions

  union all

  select
    'News functions retain security settings',
    case when count(*) = 2
      and bool_and(prosecdef)
      and bool_and(coalesce(proconfig @> array['search_path=""'], false))
      then 0 else 1 end,
    'Expected both repaired functions to remain SECURITY DEFINER with empty fixed search paths.'
  from functions

  union all

  select
    'News function execution remains scoped',
    case when
      has_function_privilege(
        'authenticated', 'public.can_read_news_update(uuid)', 'EXECUTE'
      )
      and has_function_privilege(
        'authenticated',
        'public.save_news_update(uuid,text,text,text,boolean,uuid[])',
        'EXECUTE'
      )
      and not has_function_privilege(
        'anon', 'public.can_read_news_update(uuid)', 'EXECUTE'
      )
      and not has_function_privilege(
        'anon',
        'public.save_news_update(uuid,text,text,text,boolean,uuid[])',
        'EXECUTE'
      )
      then 0 else 1 end,
    'Expected authenticated execution and no anonymous execution after the repair.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
