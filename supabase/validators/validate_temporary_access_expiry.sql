with target as (
  select to_regprocedure('public.temporary_access_state(uuid,uuid,text)') as routine
), checks as (
  select 'Temporary access state is service-only' as check_name,
    case when routine is not null
      and has_function_privilege('service_role', routine, 'EXECUTE')
      and not has_function_privilege('authenticated', routine, 'EXECUTE')
      and not has_function_privilege('anon', routine, 'EXECUTE')
      and exists (
        select 1 from pg_proc
        where oid = routine and prosecdef and proconfig @> array['search_path=""']
      )
    then 0 else 1 end as issue_count,
    'Expected a fixed-search-path routine callable by the service role.' as expectation
  from target

  union all

  select 'Password setup metadata is protected',
    case when exists (
      select 1 from pg_trigger
      where tgrelid = 'public.profiles'::regclass
        and tgname = 'protect_temporary_access_fields'
        and tgenabled in ('O', 'A')
    ) and exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles'
        and column_name = 'onboarding_password_change_claimed_at'
        and data_type = 'timestamp with time zone'
    ) then 0 else 1 end,
    'Expected a protected, expiring password change claim on the profile.'
)
select check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
