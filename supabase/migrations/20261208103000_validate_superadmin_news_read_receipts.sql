-- Validator for 20261208102000_superadmin_news_read_receipts.sql.
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'News audience function exists'::text as check_name,
    case when to_regprocedure('public.can_read_news_update(uuid)') is not null
      then 0 else 1 end::bigint as issue_count,
    'Expected public.can_read_news_update(uuid) to exist.'::text as expectation

  union all

  select
    'News audience function retains fixed security settings',
    case when exists (
      select 1
      from pg_proc
      where oid = to_regprocedure('public.can_read_news_update(uuid)')
        and prosecdef
        and provolatile = 's'
        and proconfig @> array['search_path=""']
    ) then 0 else 1 end,
    'Expected a STABLE SECURITY DEFINER function with an empty fixed search path.'

  union all

  select
    'News audience execution excludes anonymous users',
    case when has_function_privilege(
      'authenticated',
      'public.can_read_news_update(uuid)',
      'EXECUTE'
    ) and not has_function_privilege(
      'anon',
      'public.can_read_news_update(uuid)',
      'EXECUTE'
    ) then 0 else 1 end,
    'Expected authenticated execution and no anonymous execution.'

  union all

  select
    'Super-admin previews can record personal news reads',
    case when pg_get_functiondef(
      to_regprocedure('public.can_read_news_update(uuid)')
    ) ilike '%superadmin%'
      and pg_get_functiondef(
        to_regprocedure('public.can_read_news_update(uuid)')
      ) ilike '%target.organisation_id%'
      then 0 else 1 end,
    'Expected organisation members and super-admin previews to pass the secured audience check.'

  union all

  select
    'News read receipts remain owner scoped',
    case when exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'news_update_views'
        and policyname = 'news_update_views_own_insert'
        and with_check ilike '%auth.uid()%'
        and with_check ilike '%can_read_news_update%'
    ) then 0 else 1 end,
    'Expected every read receipt to belong to the signed-in user and an accessible update.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
