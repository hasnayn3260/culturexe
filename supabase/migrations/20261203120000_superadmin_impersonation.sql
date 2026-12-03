create table if not exists public.impersonation_sessions (
  id uuid primary key default gen_random_uuid(),
  impersonator_id uuid not null,
  target_user_id uuid not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz,
  end_reason text,
  user_agent text,
  ip_address inet,
  constraint impersonation_session_distinct_users
    check (impersonator_id <> target_user_id),
  constraint impersonation_session_valid_window
    check (expires_at > started_at),
  constraint impersonation_session_end_reason
    check (
      end_reason is null or end_reason in (
        'returned',
        'expired',
        'origin_access_revoked',
        'target_access_revoked',
        'superseded',
        'sign_out',
        'start_failed'
      )
    )
);

create index if not exists impersonation_sessions_impersonator_idx
  on public.impersonation_sessions (impersonator_id, started_at desc);

create index if not exists impersonation_sessions_target_idx
  on public.impersonation_sessions (target_user_id, started_at desc);

create unique index if not exists impersonation_sessions_one_active_per_admin
  on public.impersonation_sessions (impersonator_id)
  where ended_at is null;

alter table public.impersonation_sessions enable row level security;

revoke all on table public.impersonation_sessions from anon, authenticated;
grant all on table public.impersonation_sessions to service_role;

comment on table public.impersonation_sessions is
  'Service-role-only audit ledger for time-limited super-admin impersonation sessions.';

