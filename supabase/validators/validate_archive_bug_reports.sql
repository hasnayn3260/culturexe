-- Validator for 20261201110000_archive_bug_reports.sql
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'Bug report archive columns exist'::text as check_name,
    count(*) filter (where columns.column_name is null)::bigint as issue_count,
    'Expected reversible archive metadata on bug reports.'::text as expectation
  from (values ('archived_at'), ('archived_by')) as required(column_name)
  left join information_schema.columns as columns
    on columns.table_schema = 'public'
   and columns.table_name = 'bug_reports'
   and columns.column_name = required.column_name

  union all

  select
    'Existing issue reports remain current',
    count(*) filter (where archived_at is not null),
    'The migration must not archive existing reports automatically.'
  from public.bug_reports

  union all

  select
    'Archive actions are retained in issue history',
    case when exists (
      select 1
      from pg_constraint
      where conrelid = 'public.bug_report_events'::regclass
        and conname = 'bug_report_events_event_type_check'
        and pg_get_constraintdef(oid) like '%archived%restored%'
    ) then 0 else 1 end,
    'Expected archive and restore events in the immutable issue audit trail.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
