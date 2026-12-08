-- Validator for 20261208100000_threaded_review_and_home_feed.sql.
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select 'Review comments support threaded replies'::text as check_name,
    case when exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'survey_review_comments'
        and column_name = 'parent_comment_id'
    ) and to_regprocedure('public.reply_survey_review_comment(uuid,text)') is not null then 0 else 1 end::bigint as issue_count,
    'Expected existing review comments to support two-way threaded replies.'::text as expectation
  union all
  select 'Personal home feed functions exist',
    case when to_regprocedure('public.list_my_home_feed()') is not null
      and to_regprocedure('public.mark_home_notification_read(text)') is not null
      and to_regprocedure('public.mark_all_home_notifications_read()') is not null
      then 0 else 1 end,
    'Expected list, single-read and mark-all-read functions.'
  union all
  select 'Home feed functions retain fixed security settings',
    case when (
      select count(*) from pg_proc
      where oid in (
        to_regprocedure('public.list_my_home_feed()'),
        to_regprocedure('public.mark_home_notification_read(text)'),
        to_regprocedure('public.mark_all_home_notifications_read()'),
        to_regprocedure('public.reply_survey_review_comment(uuid,text)')
      ) and prosecdef and proconfig @> array['search_path=""']
    ) = 4 then 0 else 1 end,
    'Expected all personal-feed and reply functions to be SECURITY DEFINER with empty fixed search paths.'
  union all
  select 'Anonymous users cannot access the personal feed',
    case when has_function_privilege('anon', 'public.list_my_home_feed()', 'EXECUTE')
      or has_function_privilege('anon', 'public.mark_home_notification_read(text)', 'EXECUTE')
      or has_function_privilege('anon', 'public.reply_survey_review_comment(uuid,text)', 'EXECUTE')
      then 1 else 0 end,
    'The home feed and review conversation must require authentication.'
  union all
  select 'Notification read state is private',
    case when to_regclass('public.home_notification_reads') is not null
      and (select relrowsecurity from pg_class where oid = 'public.home_notification_reads'::regclass)
      and not has_table_privilege('authenticated', 'public.home_notification_reads', 'SELECT')
      then 0 else 1 end,
    'Expected per-user read state behind secured functions and RLS.'
)
select check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
