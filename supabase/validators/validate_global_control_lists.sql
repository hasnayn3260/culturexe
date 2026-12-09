-- Validator for 20261209140000_global_control_lists.sql.
-- Every returned row must report PASS with issue_count = 0.
with checks as (
  select 'Global control-list table exists'::text check_name,
    case when to_regclass('public.control_values') is not null then 0 else 1 end::bigint issue_count,
    'Expected one shared department and job-title vocabulary.'::text expectation
  union all
  select 'Organisation-scoped control-list table was removed',
    case when to_regclass('public.organisation_control_values') is null then 0 else 1 end,
    'The superseded organisation-scoped list must not remain in use.'
  union all
  select 'Global values are unique by kind and normalised value',
    case when exists (
      select 1 from pg_constraint
      where conrelid = 'public.control_values'::regclass
        and contype = 'u'
        and pg_get_constraintdef(oid) ilike '%kind%normalised_value%'
    ) then 0 else 1 end,
    'Expected a department or job title to be stored only once platform-wide.'
  union all
  select 'Browser roles cannot access control-list rows directly',
    case when has_table_privilege('anon', 'public.control_values', 'SELECT')
      or has_table_privilege('authenticated', 'public.control_values', 'SELECT')
      then 1 else 0 end,
    'Control-list administration must remain behind the super-admin API.'
  union all
  select 'Global control-list table enforces row security',
    case when exists (
      select 1 from pg_class
      where oid = 'public.control_values'::regclass and relrowsecurity
    ) then 0 else 1 end,
    'Expected RLS on the shared control-list table.'
  union all
  select 'Profile and organisation values remain synchronised globally',
    case when to_regprocedure('public.sync_profile_control_values()') is not null
      and to_regprocedure('public.sync_organisation_control_values()') is not null
      and pg_get_functiondef(to_regprocedure('public.sync_profile_control_values()')) ilike '%public.control_values%'
      and pg_get_functiondef(to_regprocedure('public.sync_organisation_control_values()')) ilike '%public.control_values%'
      then 0 else 1 end,
    'Expected imports and normal edits to retain newly encountered shared values.'
  union all
  select 'Control-list values contain no duplicates',
    count(*)::bigint,
    'Expected no duplicate normalised value within either shared list.'
  from (
    select kind, normalised_value
    from public.control_values
    group by kind, normalised_value
    having count(*) > 1
  ) duplicates
)
select check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end result,
  issue_count,
  expectation
from checks
order by check_name;
