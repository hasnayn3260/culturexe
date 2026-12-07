-- Organisation owners use the same email second factor as client accounts.

create or replace function public.client_email_mfa_verified()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_session_id uuid;
begin
  if auth.role() <> 'authenticated' then
    return true;
  end if;

  select profile.role
  into v_role
  from public.profiles as profile
  where profile.id = auth.uid();

  if v_role not in ('client', 'organisation_owner') then
    return true;
  end if;

  begin
    v_session_id := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  exception when invalid_text_representation then
    return false;
  end;

  if v_session_id is null then
    return false;
  end if;

  return exists (
    select 1
    from public.client_email_mfa_sessions as mfa
    where mfa.user_id = auth.uid()
      and mfa.auth_session_id = v_session_id
      and mfa.verified_at is not null
      and mfa.verification_expires_at > now()
  );
end;
$$;

create or replace function public.enforce_client_email_mfa()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_must_change_password boolean;
  v_path text := current_setting('request.path', true);
  v_method text := upper(coalesce(current_setting('request.method', true), ''));
begin
  if auth.role() <> 'authenticated' then
    return;
  end if;

  select profile.role, coalesce(profile.must_change_password, false)
  into v_role, v_must_change_password
  from public.profiles as profile
  where profile.id = auth.uid();

  if v_role not in ('client', 'organisation_owner') then
    return;
  end if;

  if v_method = 'GET' and v_path = '/profiles' then
    return;
  end if;

  if v_method = 'PATCH' and v_path = '/profiles' and v_must_change_password then
    return;
  end if;

  if not public.client_email_mfa_verified() then
    raise exception using
      errcode = 'P0001',
      message = 'CX008: Email verification is required for this session.';
  end if;
end;
$$;

revoke all on function public.client_email_mfa_verified() from public, anon;
revoke all on function public.enforce_client_email_mfa() from public;
grant execute on function public.client_email_mfa_verified() to authenticated, service_role;
grant execute on function public.enforce_client_email_mfa() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
