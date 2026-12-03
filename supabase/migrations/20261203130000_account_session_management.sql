create or replace function public.list_my_auth_sessions()
returns table (
  id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  user_agent text,
  ip_address text,
  is_current boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    session.id,
    session.created_at,
    session.updated_at,
    session.user_agent,
    session.ip::text,
    session.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
  from auth.sessions as session
  where session.user_id = auth.uid()
  order by
    (session.id = nullif(auth.jwt() ->> 'session_id', '')::uuid) desc,
    session.updated_at desc;
$$;

create or replace function public.revoke_my_auth_session(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count integer;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  delete from auth.sessions
  where id = p_session_id
    and user_id = auth.uid();

  get diagnostics deleted_count = row_count;
  return deleted_count = 1;
end;
$$;

create or replace function public.list_impersonation_audit(p_limit integer default 100)
returns table (
  id uuid,
  impersonator_id uuid,
  impersonator_name text,
  impersonator_email text,
  target_user_id uuid,
  target_name text,
  target_email text,
  started_at timestamptz,
  expires_at timestamptz,
  ended_at timestamptz,
  end_reason text,
  user_agent text,
  ip_address text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.profiles
    where profiles.id = auth.uid()
      and profiles.role in ('superadmin', 'super_admin')
      and profiles.active is not false
  ) then
    raise exception using errcode = '42501', message = 'Super-admin access is required.';
  end if;

  return query
  select
    session.id,
    session.impersonator_id,
    impersonator.full_name,
    impersonator.email,
    session.target_user_id,
    target.full_name,
    target.email,
    session.started_at,
    session.expires_at,
    session.ended_at,
    session.end_reason,
    session.user_agent,
    session.ip_address::text
  from public.impersonation_sessions as session
  left join public.profiles as impersonator on impersonator.id = session.impersonator_id
  left join public.profiles as target on target.id = session.target_user_id
  order by session.started_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

revoke all on function public.list_my_auth_sessions() from public, anon;
revoke all on function public.revoke_my_auth_session(uuid) from public, anon;
revoke all on function public.list_impersonation_audit(integer) from public, anon;

grant execute on function public.list_my_auth_sessions() to authenticated;
grant execute on function public.revoke_my_auth_session(uuid) to authenticated;
grant execute on function public.list_impersonation_audit(integer) to authenticated;

comment on function public.list_my_auth_sessions() is
  'Lists only the signed-in user active Supabase Auth sessions.';
comment on function public.revoke_my_auth_session(uuid) is
  'Revokes one Supabase Auth session only when it belongs to the signed-in user.';
comment on function public.list_impersonation_audit(integer) is
  'Returns the protected impersonation lifecycle ledger to active super admins.';
