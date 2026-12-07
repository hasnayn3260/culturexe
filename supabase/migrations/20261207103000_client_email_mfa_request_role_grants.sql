-- PostgREST invokes db_pre_request after switching to the JWT request role.
-- The hook must therefore be executable by both browser roles. It exposes no
-- data: anonymous requests return immediately and authenticated client
-- requests are checked against the service-managed MFA ledger.
revoke all on function public.enforce_client_email_mfa() from public;
grant execute on function public.enforce_client_email_mfa()
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';
