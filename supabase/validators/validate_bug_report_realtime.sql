-- Validator for 20261130113000_bug_report_realtime.sql
-- Every returned row must report PASS with issue_count = 0.
with checks as (
  select
    'Bug reports publish realtime changes'::text as check_name,
    case when exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'bug_reports'
    ) then 0 else 1 end::bigint as issue_count,
    'Expected RLS-filtered bug report changes in the Supabase realtime publication.'::text as expectation

  union all

  select
    'Personal issue reads remain owner scoped',
    case when exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'bug_reports'
        and policyname = 'bug_reports_read_own_or_staff'
        and lower(qual) like '%reporter_id = auth.uid()%'
    ) then 0 else 1 end,
    'Expected reporters to receive only their own issue rows unless they are staff.'

  union all

  select
    'Anonymous users retain no bug report access',
    case when has_table_privilege('anon', 'public.bug_reports', 'SELECT') then 1 else 0 end,
    'Realtime issue status must remain authenticated.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
