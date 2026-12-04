-- Validator for 20261204103000_feature_suggestion_realtime.sql.
-- Every row must report PASS with issue_count = 0.

select
  'Feature suggestions publish realtime status changes'::text as check_name,
  case when exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'feature_requests'
  ) then 'PASS' else 'FAIL' end as result,
  case when exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'feature_requests'
  ) then 0 else 1 end::bigint as issue_count,
  'Expected owner-scoped suggestion status changes to update without refreshing.'::text as expectation;
