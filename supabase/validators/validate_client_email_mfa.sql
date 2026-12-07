with checks as (
  select
    'Client email MFA table exists'::text as check_name,
    case when to_regclass('public.client_email_mfa_sessions') is null then 1 else 0 end::bigint as issue_count,
    'Expected the service-managed client email verification ledger.'::text as expectation

  union all

  select
    'Client email MFA table enforces row security',
    case when exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'client_email_mfa_sessions' and c.relrowsecurity
    ) then 0 else 1 end,
    'Expected RLS on the client email verification ledger.'

  union all

  select
    'Browser roles cannot read email MFA secrets',
    case when
      has_table_privilege('anon', 'public.client_email_mfa_sessions', 'SELECT')
      or has_table_privilege('authenticated', 'public.client_email_mfa_sessions', 'SELECT')
    then 1 else 0 end,
    'Challenge hashes and attempt counters must remain service-role only.'

  union all

  select
    'Client email MFA functions are secured',
    case when (
      select count(*)
      from pg_proc
      where oid in (
        to_regprocedure('public.client_email_mfa_verified()'),
        to_regprocedure('public.enforce_client_email_mfa()')
      )
        and prosecdef
        and proconfig @> array['search_path=""']
    ) = 2 then 0 else 1 end,
    'Expected fixed-search-path security-definer verification functions.'

  union all

  select
    'PostgREST applies the client email MFA guard',
    case when exists (
      select 1 from pg_roles
      where rolname = 'authenticator'
        and rolconfig @> array['pgrst.db_pre_request=public.enforce_client_email_mfa']
    ) then 0 else 1 end,
    'Expected every client Data API request to pass the email verification guard.'

  union all

  select
    'PostgREST request roles can invoke the MFA guard',
    case when
      has_function_privilege('anon', 'public.enforce_client_email_mfa()', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.enforce_client_email_mfa()', 'EXECUTE')
    then 0 else 1 end,
    'Expected the pre-request hook to run after PostgREST assumes either browser request role.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
