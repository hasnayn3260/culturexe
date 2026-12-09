-- Validator for 20261209130000_organisation_control_lists.sql.
-- Every returned row must report PASS with issue_count = 0.
with checks as (
  select 'Organisation control-list table exists'::text check_name,
    case when to_regclass('public.organisation_control_values') is not null then 0 else 1 end::bigint issue_count,
    'Expected organisation-scoped department and job-title values.'::text expectation
  union all
  select 'Control-list values are organisation scoped and unique',
    case when exists (select 1 from pg_constraint where conrelid = 'public.organisation_control_values'::regclass and contype = 'u') then 0 else 1 end,
    'Expected one normalised value per organisation and kind.'
  union all
  select 'Browser roles cannot access control-list rows directly',
    case when has_table_privilege('anon', 'public.organisation_control_values', 'SELECT') or has_table_privilege('authenticated', 'public.organisation_control_values', 'SELECT') then 1 else 0 end,
    'Control-list administration must remain behind the super-admin API.'
  union all
  select 'Control-list table enforces row security',
    case when exists (select 1 from pg_class where oid = 'public.organisation_control_values'::regclass and relrowsecurity) then 0 else 1 end,
    'Expected RLS on organisation control values.'
  union all
  select 'Profile control values use the profile organisation key',
    case when to_regprocedure('public.sync_profile_control_values()') is not null
      and pg_get_functiondef(to_regprocedure('public.sync_profile_control_values()')) ilike '%new.org_id%'
      and pg_get_functiondef(to_regprocedure('public.sync_profile_control_values()')) not ilike '%new.organisation_id%'
      then 0 else 1 end,
    'Expected profile control-list synchronisation to use public.profiles.org_id.'
  union all
  select 'Profile and organisation values remain synchronised',
    case when to_regprocedure('public.sync_profile_control_values()') is not null and to_regprocedure('public.sync_organisation_control_values()') is not null then 0 else 1 end,
    'Expected database triggers to retain values created by imports and normal edits.'
)
select check_name, case when issue_count = 0 then 'PASS' else 'FAIL' end result, issue_count, expectation from checks order by check_name;
