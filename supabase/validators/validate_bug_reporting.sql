-- Validator for 20261130103000_bug_reporting.sql
-- Every returned row must report PASS with issue_count = 0.
with required_tables(name) as (
  values ('bug_reports'), ('bug_report_events'), ('bug_report_attachments')
), checks as (
  select
    'Bug reporting tables exist'::text as check_name,
    count(*) filter (where to_regclass('public.' || name) is null)::bigint as issue_count,
    'Expected report, event history and private attachment metadata tables.'::text as expectation
  from required_tables

  union all

  select
    'Bug report numbers are unique and generated',
    case when exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'bug_reports'
        and column_name = 'report_number'
        and is_identity = 'YES'
    ) and exists (
      select 1
      from pg_constraint
      where conrelid = 'public.bug_reports'::regclass
        and contype = 'u'
        and pg_get_constraintdef(oid) like '%report_number%'
    ) then 0 else 1 end,
    'Expected a generated, unique human-readable report number.'

  union all

  select
    'Bug report statuses and duplicate links are constrained',
    case when exists (
      select 1 from pg_constraint
      where conrelid = 'public.bug_reports'::regclass
        and pg_get_constraintdef(oid) like '%investigating%resolved%closed%duplicate%'
    ) and exists (
      select 1 from pg_constraint
      where conrelid = 'public.bug_reports'::regclass
        and conname = 'bug_reports_duplicate_requires_target'
    ) then 0 else 1 end,
    'Expected reported, investigating, resolved, closed and duplicate states with a required duplicate target.'

  union all

  select
    'Bug reporting tables enforce row security',
    count(*) filter (where not class.relrowsecurity),
    'Expected RLS on reports, event history and attachment metadata.'
  from required_tables
  join pg_class as class on class.oid = to_regclass('public.' || required_tables.name)

  union all

  select
    'Bug report read policies are scoped to owner or staff',
    case when count(*) = 3
      and bool_and(lower(qual) like '%auth.uid()%')
      and bool_and(lower(qual) like '%profiles%')
      then 0 else 1 end,
    'Expected authenticated reporters to read their own issues and active staff to read all issues.'
  from pg_policies
  where schemaname = 'public'
    and policyname in (
      'bug_reports_read_own_or_staff',
      'bug_report_events_read_own_or_staff',
      'bug_report_attachments_read_own_or_staff'
    )

  union all

  select
    'Anonymous users have no bug reporting table access',
    case when
      has_table_privilege('anon', 'public.bug_reports', 'SELECT')
      or has_table_privilege('anon', 'public.bug_report_events', 'SELECT')
      or has_table_privilege('anon', 'public.bug_report_attachments', 'SELECT')
      then 1 else 0 end,
    'Expected authenticated access only.'

  union all

  select
    'Bug report attachment bucket is private and limited',
    case when exists (
      select 1 from storage.buckets
      where id = 'bug-report-attachments'
        and not public
        and file_size_limit = 5242880
        and allowed_mime_types @> array['image/png', 'application/pdf', 'text/plain']
    ) then 0 else 1 end,
    'Expected a private five-megabyte bucket restricted to supported diagnostic file types.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
