-- Validator for 20261209100000_repair_home_feed_execution_grants.sql.
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'Authenticated users can use the personal home feed'::text as check_name,
    case when
      has_function_privilege('authenticated', 'public.list_my_home_feed()', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.mark_home_notification_read(text)', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.mark_all_home_notifications_read()', 'EXECUTE')
    then 0 else 1 end::bigint as issue_count,
    'Expected authenticated users to list and update their personal notification feed.'::text as expectation

  union all

  select
    'Anonymous users cannot use the personal home feed',
    case when
      has_function_privilege('anon', 'public.list_my_home_feed()', 'EXECUTE')
      or has_function_privilege('anon', 'public.mark_home_notification_read(text)', 'EXECUTE')
      or has_function_privilege('anon', 'public.mark_all_home_notifications_read()', 'EXECUTE')
    then 1 else 0 end,
    'Expected all personal home-feed operations to require authentication.'

  union all

  select
    'Home-feed functions retain fixed security settings',
    case when (
      select count(*)
      from pg_proc
      where oid in (
        to_regprocedure('public.list_my_home_feed()'),
        to_regprocedure('public.mark_home_notification_read(text)'),
        to_regprocedure('public.mark_all_home_notifications_read()')
      )
        and prosecdef
        and proconfig @> array['search_path=""']
    ) = 3 then 0 else 1 end,
    'Expected all repaired functions to remain SECURITY DEFINER with empty fixed search paths.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
