-- Validator for 20261130090000_client_news_updates.sql
-- Every returned row must report PASS with issue_count = 0.
with checks as (
  select
    'News tables exist'::text as check_name,
    case when to_regclass('public.news_updates') is not null
      and to_regclass('public.news_update_organisations') is not null
      and to_regclass('public.news_update_views') is not null
      then 0 else 1 end::bigint as issue_count,
    'Expected news, organisation audience and per-user view tables.'::text as expectation

  union all

  select
    'News tables enforce row security',
    count(*) filter (where not relrowsecurity),
    'Expected RLS to be enabled on every client news table.'
  from pg_class
  where oid in (
    'public.news_updates'::regclass,
    'public.news_update_organisations'::regclass,
    'public.news_update_views'::regclass
  )

  union all

  select
    'Required news policies exist',
    case when count(*) = 8 then 0 else 1 end,
    'Expected staff management, client read and per-user view policies.'
  from pg_policies
  where schemaname = 'public'
    and policyname in (
      'news_updates_staff_all',
      'news_updates_client_read',
      'news_update_organisations_staff_all',
      'news_update_organisations_client_read',
      'news_update_views_staff_read',
      'news_update_views_own_read',
      'news_update_views_own_insert',
      'news_update_views_own_update'
    )

  union all

  select
    'Anonymous users have no news table access',
    case when
      has_table_privilege('anon', 'public.news_updates', 'SELECT')
      or has_table_privilege('anon', 'public.news_update_organisations', 'SELECT')
      or has_table_privilege('anon', 'public.news_update_views', 'SELECT')
      then 1 else 0 end,
    'News and read receipts must require authentication.'

  union all

  select
    'Authenticated users have policy-scoped news access',
    case when
      has_table_privilege('authenticated', 'public.news_updates', 'SELECT')
      and has_table_privilege('authenticated', 'public.news_update_organisations', 'SELECT')
      and has_table_privilege('authenticated', 'public.news_update_views', 'SELECT')
      and has_table_privilege('authenticated', 'public.news_update_views', 'INSERT')
      then 0 else 1 end,
    'Expected authenticated users to use the RLS-scoped news workflow.'

  union all

  select
    'News audience and views are unique',
    case when count(*) = 2 then 0 else 1 end,
    'Expected one target per organisation and one read receipt per user.'
  from pg_constraint
  where conrelid in (
    'public.news_update_organisations'::regclass,
    'public.news_update_views'::regclass
  )
    and contype = 'p'

  union all

  select
    'Published news requires a publication date',
    case when exists (
      select 1
      from pg_constraint
      where conrelid = 'public.news_updates'::regclass
        and conname = 'news_updates_publication_date_check'
    ) then 0 else 1 end,
    'Expected published announcements to have a publication timestamp.'

  union all

  select
    'News save function is secured',
    case when 2 = (
      select count(*)
      from pg_proc
      where oid in (
        to_regprocedure('public.can_read_news_update(uuid)'),
        to_regprocedure('public.save_news_update(uuid,text,text,text,boolean,uuid[])')
      )
        and prosecdef
        and proconfig @> array['search_path=""']
    )
      and exists (
      select 1
      from pg_proc
      where oid = to_regprocedure(
        'public.save_news_update(uuid,text,text,text,boolean,uuid[])'
      )
    )
      and has_function_privilege(
        'authenticated',
        'public.save_news_update(uuid,text,text,text,boolean,uuid[])',
        'EXECUTE'
      )
      and not has_function_privilege(
        'anon',
        'public.save_news_update(uuid,text,text,text,boolean,uuid[])',
        'EXECUTE'
      )
      and has_function_privilege(
        'authenticated',
        'public.can_read_news_update(uuid)',
        'EXECUTE'
      )
      and not has_function_privilege(
        'anon',
        'public.can_read_news_update(uuid)',
        'EXECUTE'
      )
      then 0 else 1 end,
    'Expected fixed-search-path audience and staff save functions with no anonymous execution.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
