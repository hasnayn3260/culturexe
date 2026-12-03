-- Validator for 20261203130000_account_session_management.sql
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'Account session functions exist'::text as check_name,
    case when
      to_regprocedure('public.list_my_auth_sessions()') is not null
      and to_regprocedure('public.revoke_my_auth_session(uuid)') is not null
      and to_regprocedure('public.list_impersonation_audit(integer)') is not null
      then 0 else 1 end::bigint as issue_count,
    'Expected session listing, scoped revocation and impersonation-audit functions.'::text as expectation

  union all

  select
    'Account session functions retain fixed security settings',
    case when (
      select count(*)
      from pg_proc
      where oid in (
        to_regprocedure('public.list_my_auth_sessions()'),
        to_regprocedure('public.revoke_my_auth_session(uuid)'),
        to_regprocedure('public.list_impersonation_audit(integer)')
      )
        and prosecdef
        and proconfig @> array['search_path=""']
    ) = 3 then 0 else 1 end,
    'Expected all three functions to be SECURITY DEFINER with empty fixed search paths.'

  union all

  select
    'Anonymous users cannot manage account sessions',
    case when
      has_function_privilege('anon', 'public.list_my_auth_sessions()', 'EXECUTE')
      or has_function_privilege('anon', 'public.revoke_my_auth_session(uuid)', 'EXECUTE')
      or has_function_privilege('anon', 'public.list_impersonation_audit(integer)', 'EXECUTE')
      then 1 else 0 end,
    'Expected every session and audit operation to require authentication.'

  union all

  select
    'Authenticated users can manage their own sessions',
    case when
      has_function_privilege('authenticated', 'public.list_my_auth_sessions()', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.revoke_my_auth_session(uuid)', 'EXECUTE')
      then 0 else 1 end,
    'Expected authenticated users to list and revoke only their own sessions.'

  union all

  select
    'Session revocation is owner scoped',
    case when exists (
      select 1
      from pg_proc
      where oid = to_regprocedure('public.revoke_my_auth_session(uuid)')
        and prosrc ilike '%user_id = auth.uid()%'
    ) then 0 else 1 end,
    'Expected revocation to require the auth session to belong to auth.uid().' 

  union all

  select
    'Impersonation audit is role guarded',
    case when exists (
      select 1
      from pg_proc
      where oid = to_regprocedure('public.list_impersonation_audit(integer)')
        and prosrc ilike '%role in (''superadmin'', ''super_admin'')%'
    ) then 0 else 1 end,
    'Expected only active super admins to read the impersonation audit ledger.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
