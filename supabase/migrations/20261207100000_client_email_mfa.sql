create table if not exists public.client_email_mfa_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  auth_session_id uuid not null,
  code_hash text,
  challenge_expires_at timestamptz,
  verified_at timestamptz,
  verification_expires_at timestamptz,
  failed_attempts smallint not null default 0,
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint client_email_mfa_attempts_valid
    check (failed_attempts between 0 and 5),
  constraint client_email_mfa_verification_window
    check (
      (verified_at is null and verification_expires_at is null)
      or (verified_at is not null and verification_expires_at > verified_at)
    ),
  unique (user_id, auth_session_id)
);

create index if not exists client_email_mfa_active_idx
  on public.client_email_mfa_sessions (user_id, auth_session_id, verification_expires_at);

alter table public.client_email_mfa_sessions enable row level security;

revoke all on table public.client_email_mfa_sessions from public, anon, authenticated;
grant all on table public.client_email_mfa_sessions to service_role;

comment on table public.client_email_mfa_sessions is
  'Service-managed email second-factor challenges bound to one Supabase Auth session.';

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

  select p.role
  into v_role
  from public.profiles p
  where p.id = auth.uid();

  if v_role is distinct from 'client' then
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
    from public.client_email_mfa_sessions mfa
    where mfa.user_id = auth.uid()
      and mfa.auth_session_id = v_session_id
      and mfa.verified_at is not null
      and mfa.verification_expires_at > now()
  );
end;
$$;

revoke all on function public.client_email_mfa_verified() from public, anon;
grant execute on function public.client_email_mfa_verified() to authenticated, service_role;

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

  select p.role, coalesce(p.must_change_password, false)
  into v_role, v_must_change_password
  from public.profiles p
  where p.id = auth.uid();

  if v_role is distinct from 'client' then
    return;
  end if;

  -- AuthContext needs this one owner-scoped read to establish the account role
  -- before the client email challenge can be displayed. Existing profile RLS
  -- remains authoritative, and writes are not exempted.
  if v_method = 'GET' and v_path = '/profiles' then
    return;
  end if;

  -- A newly provisioned client must be able to clear the temporary-password
  -- flag after changing the Auth password. This exemption is limited to the
  -- profile resource and only exists while that server-owned flag is true.
  if v_method = 'PATCH' and v_path = '/profiles' and v_must_change_password then
    return;
  end if;

  if not public.client_email_mfa_verified() then
    raise exception using
      errcode = 'P0001',
      message = 'CX008: Email verification is required for this client session.';
  end if;
end;
$$;

revoke all on function public.enforce_client_email_mfa() from public, anon, authenticated;
grant execute on function public.enforce_client_email_mfa() to service_role;

-- Apply the guard to every PostgREST table and RPC request. Auth endpoints are
-- separate from PostgREST and are therefore not affected.
alter role authenticator set pgrst.db_pre_request = 'public.enforce_client_email_mfa';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';

