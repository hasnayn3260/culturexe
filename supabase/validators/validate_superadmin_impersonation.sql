-- Validator for 20261203120000_superadmin_impersonation.sql
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'Impersonation audit table exists'::text as check_name,
    case when to_regclass('public.impersonation_sessions') is null
      then 1 else 0 end::bigint as issue_count,
    'Expected a service-managed impersonation session ledger.'::text as expectation

  union all

  select
    'Impersonation audit table enforces row security',
    case when exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = 'impersonation_sessions'
        and c.relrowsecurity
    ) then 0 else 1 end,
    'Expected RLS on the impersonation audit ledger.'

  union all

  select
    'Browser roles cannot access impersonation audit rows',
    case when
      has_table_privilege('anon', 'public.impersonation_sessions', 'SELECT,INSERT,UPDATE,DELETE')
      or has_table_privilege('authenticated', 'public.impersonation_sessions', 'SELECT,INSERT,UPDATE,DELETE')
      then 1 else 0 end,
    'Expected the impersonation ledger to remain service-role only.'

  union all

  select
    'Only one active impersonation exists per administrator',
    case when exists (
      select 1
      from pg_indexes
      where schemaname = 'public'
        and tablename = 'impersonation_sessions'
        and indexname = 'impersonation_sessions_one_active_per_admin'
        and indexdef ilike '%where (ended_at is null)%'
    ) then 0 else 1 end,
    'Expected one active temporary session per originating super admin.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;

