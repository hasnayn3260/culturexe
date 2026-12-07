-- Validator for the organisation-owner email-MFA request-role repair.
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'PostgREST request roles can invoke the MFA guard'::text as check_name,
    case when
      has_function_privilege('anon', 'public.enforce_client_email_mfa()', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.enforce_client_email_mfa()', 'EXECUTE')
      and has_function_privilege('service_role', 'public.enforce_client_email_mfa()', 'EXECUTE')
    then 0 else 1 end::bigint as issue_count,
    'Expected the pre-request hook to run after PostgREST assumes either browser request role.'::text as expectation
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;

