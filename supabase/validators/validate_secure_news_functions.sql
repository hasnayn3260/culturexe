-- Validator for 20261130091000_secure_news_functions.sql
-- Every returned row must report PASS with issue_count = 0.
with functions as (
  select
    p.oid,
    p.proname,
    p.prosecdef,
    p.proconfig
  from pg_proc as p
  where p.oid in (
    to_regprocedure('public.can_read_news_update(uuid)'),
    to_regprocedure('public.save_news_update(uuid,text,text,text,boolean,uuid[])')
  )
), checks as (
  select
    'News functions exist'::text as check_name,
    case when count(*) = 2 then 0 else 1 end::bigint as issue_count,
    'Expected the audience check and atomic news save functions.'::text as expectation
  from functions

  union all

  select
    'News functions are security definer with fixed search paths',
    count(*) filter (
      where not prosecdef
        or not coalesce(proconfig @> array['search_path=""'], false)
    ),
    'Expected both functions to securely access news data with empty search paths.'
  from functions

  union all

  select
    'Authenticated users can execute news functions',
    case when
      has_function_privilege(
        'authenticated', 'public.can_read_news_update(uuid)', 'EXECUTE'
      )
      and has_function_privilege(
        'authenticated',
        'public.save_news_update(uuid,text,text,text,boolean,uuid[])',
        'EXECUTE'
      )
      then 0 else 1 end,
    'Expected authenticated execution; save_news_update performs its own staff-role check.'

  union all

  select
    'Anonymous users cannot execute news functions',
    case when
      has_function_privilege(
        'anon', 'public.can_read_news_update(uuid)', 'EXECUTE'
      )
      or has_function_privilege(
        'anon',
        'public.save_news_update(uuid,text,text,text,boolean,uuid[])',
        'EXECUTE'
      )
      then 1 else 0 end,
    'Expected both news functions to reject anonymous execution.'

  union all

  select
    'Client news policies use the secured audience function',
    case when count(*) = 3
      and bool_and(qual ilike '%can_read_news_update%'
        or with_check ilike '%can_read_news_update%')
      then 0 else 1 end,
    'Expected news, audience and read-receipt policies to use the secured audience check.'
  from pg_policies
  where schemaname = 'public'
    and policyname in (
      'news_updates_client_read',
      'news_update_organisations_client_read',
      'news_update_views_own_insert'
    )
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
