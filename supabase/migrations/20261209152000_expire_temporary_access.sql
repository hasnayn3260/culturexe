alter table public.profiles
  add column if not exists onboarding_password_change_claimed_at timestamptz;

create or replace function public.protect_temporary_access_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and auth.role() is distinct from 'service_role' then
    if (new.must_change_password, new.temporary_password_issued_at,
        new.onboarding_completed_at, new.onboarding_email_message_id,
        new.onboarding_email_sent_at, new.onboarding_password_change_claimed_at)
       is distinct from
       (old.must_change_password, old.temporary_password_issued_at,
        old.onboarding_completed_at, old.onboarding_email_message_id,
        old.onboarding_email_sent_at, old.onboarding_password_change_claimed_at) then
      raise exception using errcode = '42501', message = 'Temporary access fields are managed by the server.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_temporary_access_fields on public.profiles;
create trigger protect_temporary_access_fields
before update on public.profiles
for each row execute function public.protect_temporary_access_fields();

create or replace function public.temporary_access_state(p_user_id uuid, p_session_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_at timestamptz;
  v_profile public.profiles%rowtype;
  v_queue_status text;
  v_now timestamptz;
  v_expires_at timestamptz;
begin
  select created_at into v_session_at
  from auth.sessions
  where id = p_session_id and user_id = p_user_id;

  if v_session_at is null then
    return jsonb_build_object('state', 'sign_in_again');
  end if;

  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  if not found or v_profile.active is false then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if not v_profile.must_change_password then
    return jsonb_build_object('state', 'complete');
  end if;

  if exists (
    select 1 from public.impersonation_sessions as impersonation
    where impersonation.target_user_id = p_user_id
      and impersonation.end_reason is distinct from 'start_failed'
      and v_session_at between impersonation.started_at
        and least(impersonation.ended_at, impersonation.expires_at)
  ) then
    return jsonb_build_object('state', 'unavailable');
  end if;

  v_now := clock_timestamp();
  if v_profile.onboarding_password_change_claimed_at > v_now - interval '2 minutes' then
    return jsonb_build_object('state', 'finishing');
  end if;

  select status into v_queue_status
  from public.onboarding_email_queue
  where user_id = p_user_id;

  if v_queue_status in ('pending', 'processing', 'paused') then
    return jsonb_build_object('state', 'queued');
  end if;

  if v_profile.temporary_password_issued_at > v_session_at then
    return jsonb_build_object('state', 'sign_in_again');
  end if;

  v_expires_at := v_profile.onboarding_email_sent_at + interval '720 hours';
  if v_expires_at is null or v_expires_at <= v_now then
    if p_action = 'resend' then
      insert into public.onboarding_email_queue as queue (user_id)
      values (p_user_id)
      on conflict (user_id) do update set
        status = 'pending',
        attempts = 0,
        next_attempt_at = v_now,
        claimed_at = null,
        last_error_code = null,
        last_error_message = null,
        postmark_message_id = null,
        sent_at = null,
        updated_at = v_now
      where queue.status in ('sent', 'failed');
      return jsonb_build_object('state', 'queued');
    end if;
    return jsonb_build_object('state', case when v_expires_at is null then 'email_needed' else 'expired' end);
  end if;

  if p_action = 'claim' then
    update public.profiles
    set onboarding_password_change_claimed_at = v_now
    where id = p_user_id;
    return jsonb_build_object('state', 'ready', 'claimedAt', v_now);
  end if;

  return jsonb_build_object('state', 'ready', 'expiresAt', v_expires_at);
end;
$$;

revoke all on function public.protect_temporary_access_fields() from public, anon, authenticated;
revoke all on function public.temporary_access_state(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.temporary_access_state(uuid, uuid, text) to service_role;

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

  select profile.role, profile.must_change_password
  into v_role, v_must_change_password
  from public.profiles as profile
  where profile.id = auth.uid();

  if v_method = 'GET' and v_path = '/profiles' then
    return;
  end if;
  if v_must_change_password then
    raise exception using errcode = 'P0001', message = 'Complete temporary password setup before continuing.';
  end if;
  if v_role not in ('client', 'organisation_owner') then
    return;
  end if;
  if not public.client_email_mfa_verified() then
    raise exception using
      errcode = 'P0001',
      message = 'CX008: Email verification is required for this session.';
  end if;
end;
$$;

notify pgrst, 'reload schema';
