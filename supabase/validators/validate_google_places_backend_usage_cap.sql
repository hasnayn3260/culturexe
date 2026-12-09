-- Validator for 20261209102000_google_places_backend_usage_cap.sql.
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'Google Places usage ledger exists'::text as check_name,
    case when to_regclass('public.google_places_monthly_usage') is null
      then 1 else 0 end::bigint as issue_count,
    'Expected a private monthly Google Places request counter.'::text as expectation

  union all

  select
    'Google Places usage ledger enforces row security',
    case when exists (
      select 1
      from pg_class as relation
      join pg_namespace as namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = 'public'
        and relation.relname = 'google_places_monthly_usage'
        and relation.relrowsecurity
    ) then 0 else 1 end,
    'Expected RLS on the server-managed request counter.'

  union all

  select
    'Google Places reservation function is secured',
    case when exists (
      select 1
      from pg_proc
      where oid = to_regprocedure('public.reserve_google_places_request(integer)')
        and prosecdef
        and proconfig @> array['search_path=""']
    ) then 0 else 1 end,
    'Expected a SECURITY DEFINER reservation function with an empty fixed search path.'

  union all

  select
    'Only the service role can reserve Google Places requests',
    case when
      has_function_privilege(
        'service_role',
        'public.reserve_google_places_request(integer)',
        'EXECUTE'
      )
      and not has_function_privilege(
        'anon',
        'public.reserve_google_places_request(integer)',
        'EXECUTE'
      )
      and not has_function_privilege(
        'authenticated',
        'public.reserve_google_places_request(integer)',
        'EXECUTE'
      )
      then 0 else 1 end,
    'Expected the trusted backend to be the only caller of the usage gate.'

  union all

  select
    'Google Places monthly limit has an absolute ceiling',
    case when pg_get_functiondef(
      to_regprocedure('public.reserve_google_places_request(integer)')
    ) ilike '%least(coalesce(p_monthly_limit, 9000), 9300)%'
      then 0 else 1 end,
    'Expected the database to cap configuration at 9,300 requests per month.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
