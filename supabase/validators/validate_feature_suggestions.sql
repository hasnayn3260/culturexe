-- Validator for 20261204100000_feature_suggestions.sql.
-- Every row must report PASS with issue_count = 0.

with checks as (
  select 'Feature suggestion tables exist'::text as check_name,
    (select count(*) from (values
      ('feature_requests'), ('feature_request_events'), ('feature_request_attachments')
    ) expected(name) where to_regclass('public.' || expected.name) is null)::bigint as issue_count,
    'Expected separate suggestion, audit-event and private-attachment tables.'::text as expectation

  union all

  select 'Feature suggestions remain separate from bugs',
    case when exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'bug_reports'
        and column_name in ('desired_outcome', 'benefit')
    ) then 1 else 0 end,
    'Feature-specific fields must not be added to the operational bug ledger.'

  union all

  select 'Feature statuses and duplicates are constrained',
    case when exists (
      select 1 from pg_constraint
      where conrelid = 'public.feature_requests'::regclass
        and pg_get_constraintdef(oid) ilike '%submitted%under_review%planned%declined%delivered%duplicate%'
    ) and exists (
      select 1 from pg_constraint
      where conrelid = 'public.feature_requests'::regclass
        and conname = 'feature_requests_duplicate_requires_target'
    ) then 0 else 1 end,
    'Expected the product workflow and required original request for duplicates.'

  union all

  select 'Feature suggestion tables enforce row security',
    (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname in ('feature_requests', 'feature_request_events', 'feature_request_attachments')
        and not c.relrowsecurity),
    'Expected RLS on every feature-suggestion table.'

  union all

  select 'Anonymous users have no feature suggestion table access',
    (select count(*) from information_schema.role_table_grants
      where grantee = 'anon' and table_schema = 'public'
        and table_name in ('feature_requests', 'feature_request_events', 'feature_request_attachments')),
    'Feature suggestions and their attachments must require authentication.'

  union all

  select 'Feature suggestion reads are owner or staff scoped',
    case when (select count(*) from pg_policies
      where schemaname = 'public'
        and tablename in ('feature_requests', 'feature_request_events', 'feature_request_attachments')
        and roles @> array['authenticated']::name[]) = 3 then 0 else 1 end,
    'Expected reporters to read their own suggestions and active staff to manage all suggestions.'

  union all

  select 'Feature attachment bucket is private and limited',
    case when exists (
      select 1 from storage.buckets
      where id = 'feature-request-attachments'
        and public = false and file_size_limit = 5242880
    ) then 0 else 1 end,
    'Expected a private five-megabyte bucket for suggestion supporting files.'

)
select check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
