create table if not exists public.onboarding_email_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'paused', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  last_error_code text,
  last_error_message text,
  postmark_message_id text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists onboarding_email_queue_due_idx
  on public.onboarding_email_queue (status, next_attempt_at, created_at)
  where sent_at is null;

alter table public.onboarding_email_queue enable row level security;
alter table public.onboarding_email_queue force row level security;

revoke all on table public.onboarding_email_queue from public, anon, authenticated;
grant select, insert, update, delete on table public.onboarding_email_queue to service_role;

create or replace function public.claim_onboarding_email_jobs(p_limit integer default 25)
returns table(id uuid, user_id uuid, attempts integer)
language sql
security definer
set search_path = ''
as $$
  with candidates as (
    select queue.id
    from public.onboarding_email_queue as queue
    where queue.sent_at is null
      and queue.next_attempt_at <= now()
      and (
        queue.status in ('pending', 'paused')
        or (
          queue.status = 'processing'
          and queue.claimed_at < now() - interval '15 minutes'
        )
      )
    order by queue.next_attempt_at, queue.created_at
    for update skip locked
    limit least(greatest(coalesce(p_limit, 25), 1), 100)
  ),
  claimed as (
    update public.onboarding_email_queue as queue
    set status = 'processing',
        attempts = queue.attempts + 1,
        claimed_at = now(),
        updated_at = now()
    from candidates
    where queue.id = candidates.id
    returning queue.id, queue.user_id, queue.attempts
  )
  select claimed.id, claimed.user_id, claimed.attempts
  from claimed;
$$;

revoke all on function public.claim_onboarding_email_jobs(integer)
  from public, anon, authenticated;
grant execute on function public.claim_onboarding_email_jobs(integer)
  to service_role;
