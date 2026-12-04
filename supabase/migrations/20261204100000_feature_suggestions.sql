-- Separate feature-suggestion workflow. Suggestions intentionally do not share
-- bug-report tables so product demand cannot distort operational defect data.

create table if not exists public.feature_requests (
  id uuid primary key default gen_random_uuid(),
  request_number bigint generated always as identity unique,
  organisation_id uuid references public.organisations(id) on delete set null,
  requester_id uuid not null references public.profiles(id) on delete restrict,
  requester_name text not null check (char_length(btrim(requester_name)) between 1 and 160),
  requester_email text not null check (char_length(btrim(requester_email)) between 3 and 254),
  requester_role text,
  category text not null default 'other'
    check (category in ('workflow', 'reporting', 'analytics', 'integration', 'accessibility', 'other')),
  priority text not null default 'important'
    check (priority in ('nice_to_have', 'important', 'high_value')),
  status text not null default 'submitted'
    check (status in ('submitted', 'under_review', 'planned', 'declined', 'delivered', 'duplicate')),
  title text not null check (char_length(btrim(title)) between 3 and 200),
  problem text not null check (char_length(btrim(problem)) between 3 and 5000),
  desired_outcome text not null check (char_length(btrim(desired_outcome)) between 3 and 5000),
  benefit text check (benefit is null or char_length(benefit) <= 5000),
  extra_context text check (extra_context is null or char_length(extra_context) <= 5000),
  url text not null check (char_length(url) <= 2000),
  route text not null check (char_length(route) <= 1000),
  page_title text check (page_title is null or char_length(page_title) <= 300),
  app_version text,
  browser_name text,
  browser_version text,
  os_name text,
  device_type text check (device_type is null or device_type in ('desktop', 'tablet', 'mobile', 'unknown')),
  viewport jsonb not null default '{}'::jsonb,
  duplicate_of uuid references public.feature_requests(id) on delete set null,
  support_note text check (support_note is null or char_length(support_note) <= 5000),
  support_email_message_id text,
  receipt_email_message_id text,
  receipt_email_sent_at timestamptz,
  status_email_message_id text,
  status_email_sent_at timestamptz,
  status_changed_at timestamptz not null default now(),
  status_changed_by uuid references public.profiles(id) on delete set null,
  archived_at timestamptz,
  archived_by uuid references public.profiles(id) on delete set null,
  delivered_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint feature_requests_duplicate_requires_target check (
    status <> 'duplicate' or duplicate_of is not null
  ),
  constraint feature_requests_cannot_duplicate_itself check (
    duplicate_of is null or duplicate_of <> id
  )
);

create table if not exists public.feature_request_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.feature_requests(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null
    check (event_type in ('submitted', 'status_changed', 'note_added', 'email_sent', 'email_failed', 'archived', 'restored')),
  previous_status text check (
    previous_status is null or previous_status in ('submitted', 'under_review', 'planned', 'declined', 'delivered', 'duplicate')
  ),
  new_status text check (
    new_status is null or new_status in ('submitted', 'under_review', 'planned', 'declined', 'delivered', 'duplicate')
  ),
  note text check (note is null or char_length(note) <= 5000),
  details jsonb not null default '{}'::jsonb,
  email_message_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.feature_request_attachments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.feature_requests(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  storage_path text not null unique,
  original_name text not null check (char_length(btrim(original_name)) between 1 and 255),
  content_type text not null check (char_length(content_type) <= 160),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 5242880),
  created_at timestamptz not null default now()
);

create index if not exists feature_requests_status_created_idx
  on public.feature_requests (status, created_at desc);
create index if not exists feature_requests_organisation_created_idx
  on public.feature_requests (organisation_id, created_at desc);
create index if not exists feature_requests_requester_created_idx
  on public.feature_requests (requester_id, created_at desc);
create index if not exists feature_request_events_request_idx
  on public.feature_request_events (request_id, created_at desc);
create index if not exists feature_request_attachments_request_idx
  on public.feature_request_attachments (request_id, created_at);

alter table public.feature_requests enable row level security;
alter table public.feature_request_events enable row level security;
alter table public.feature_request_attachments enable row level security;

drop policy if exists feature_requests_read_own_or_staff on public.feature_requests;
create policy feature_requests_read_own_or_staff
on public.feature_requests for select to authenticated
using (
  requester_id = auth.uid()
  or exists (
    select 1 from public.profiles as profile
    where profile.id = auth.uid()
      and profile.active is distinct from false
      and profile.role in ('consultant', 'admin', 'superadmin', 'super_admin')
  )
);

drop policy if exists feature_request_events_read_own_or_staff on public.feature_request_events;
create policy feature_request_events_read_own_or_staff
on public.feature_request_events for select to authenticated
using (
  exists (
    select 1 from public.feature_requests as request
    where request.id = request_id
      and (
        request.requester_id = auth.uid()
        or exists (
          select 1 from public.profiles as profile
          where profile.id = auth.uid()
            and profile.active is distinct from false
            and profile.role in ('consultant', 'admin', 'superadmin', 'super_admin')
        )
      )
  )
);

drop policy if exists feature_request_attachments_read_own_or_staff on public.feature_request_attachments;
create policy feature_request_attachments_read_own_or_staff
on public.feature_request_attachments for select to authenticated
using (
  exists (
    select 1 from public.feature_requests as request
    where request.id = request_id
      and (
        request.requester_id = auth.uid()
        or exists (
          select 1 from public.profiles as profile
          where profile.id = auth.uid()
            and profile.active is distinct from false
            and profile.role in ('consultant', 'admin', 'superadmin', 'super_admin')
        )
      )
  )
);

revoke all on public.feature_requests from anon;
revoke all on public.feature_request_events from anon;
revoke all on public.feature_request_attachments from anon;
grant select on public.feature_requests to authenticated;
grant select on public.feature_request_events to authenticated;
grant select on public.feature_request_attachments to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'feature-request-attachments',
  'feature-request-attachments',
  false,
  5242880,
  array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif',
    'application/pdf', 'text/plain', 'text/csv', 'application/json'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

comment on table public.feature_requests is
  'User-submitted product suggestions managed separately from operational bug reports.';
comment on table public.feature_request_events is
  'Immutable audit history for feature-request progress, notes and email delivery.';
comment on table public.feature_request_attachments is
  'Metadata for private files uploaded with feature suggestions.';

notify pgrst, 'reload schema';
