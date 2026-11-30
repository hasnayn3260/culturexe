-- Validator for 20261130130000_automatic_error_reporting.sql
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'Automatic error recurrence columns exist'::text as check_name,
    (select count(*) from (values ('occurrence_count'), ('first_seen_at'), ('last_seen_at')) expected(column_name)
      where not exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'bug_reports'
          and columns.column_name = expected.column_name
      ))::bigint as issue_count,
    'Expected occurrence count and first/last seen timestamps.'::text as expectation

  union all

  select
    'Automatic error sources are allowed',
    case when exists (
      select 1 from pg_constraint
      where conrelid = 'public.bug_reports'::regclass
        and conname = 'bug_reports_source_check'
        and pg_get_constraintdef(oid) like '%automatic-frontend%'
        and pg_get_constraintdef(oid) like '%automatic-backend%'
    ) then 0 else 1 end,
    'Expected separate automatic frontend and backend sources.'

  union all

  select
    'Automatic fingerprints are deduplicated',
    case when to_regclass('public.bug_reports_automatic_fingerprint_key') is null then 1 else 0 end,
    'Expected one recurring issue per automatic source and fingerprint.'

  union all

  select
    'Automatic occurrence events are supported',
    case when exists (
      select 1 from pg_constraint
      where conrelid = 'public.bug_report_events'::regclass
        and conname = 'bug_report_events_event_type_check'
        and pg_get_constraintdef(oid) like '%automatic_occurrence%'
    ) then 0 else 1 end,
    'Expected repeat detections to be recorded in the issue audit trail.'
)
select check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
