-- Reassert the PostgREST pre-request hook privileges after extending the
-- shared email-MFA guard to organisation owners. PostgREST runs the hook only
-- after assuming the request JWT role, so both browser roles need EXECUTE.

revoke all on function public.enforce_client_email_mfa() from public;
grant execute on function public.enforce_client_email_mfa()
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';

