-- Persistent, auditable support issue reporting. Reports are created and
-- managed through authenticated server endpoints; clients receive read-only
-- access to their own records and staff can read all records through RLS.

create table if not exists public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  report_number bigint generated always as identity unique,
  organisation_id uuid references public.organisations(id) on delete set null,
  reporter_id uuid not null references public.profiles(id) on delete restrict,
  reporter_name text not null check (char_length(btrim(reporter_name)) between 1 and 160),
  reporter_email text not null check (char_length(btrim(reporter_email)) between 3 and 254),
  reporter_role text,
  category text not null default 'other'
    check (category in ('ui', 'functionality', 'data', 'performance', 'access', 'other')),
  severity text not null default 'warning'
    check (severity in ('minor', 'warning', 'blocking')),
  status text not null default 'reported'
    check (status in ('reported', 'investigating', 'resolved', 'closed', 'duplicate')),
  source text not null default 'button'
    check (source in ('button', 'context-menu')),
  summary text not null check (char_length(btrim(summary)) between 3 and 200),
  description text not null check (char_length(btrim(description)) between 3 and 5000),
  extra_context text check (extra_context is null or char_length(extra_context) <= 5000),
  url text not null check (char_length(url) <= 2000),
  route text not null check (char_length(route) <= 1000),
  page_title text check (page_title is null or char_length(page_title) <= 300),
  component text check (component is null or char_length(component) <= 200),
  status_code text check (status_code is null or char_length(status_code) <= 80),
  browser_name text,
  browser_version text,
  os_name text,
  device_type text check (device_type is null or device_type in ('desktop', 'tablet', 'mobile', 'unknown')),
  app_version text,
  user_agent text check (user_agent is null or char_length(user_agent) <= 1200),
  viewport jsonb not null default '{}'::jsonb,
  target jsonb not null default '{}'::jsonb,
  diagnostic_context jsonb not null default '{}'::jsonb,
  fingerprint text not null check (char_length(fingerprint) <= 1000),
  duplicate_of uuid references public.bug_reports(id) on delete set null,
  support_note text check (support_note is null or char_length(support_note) <= 5000),
  support_email_message_id text,
  receipt_email_message_id text,
  receipt_email_sent_at timestamptz,
  status_email_message_id text,
  status_email_sent_at timestamptz,
  status_changed_at timestamptz not null default now(),
  status_changed_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  closed_at timestamptz,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bug_reports_duplicate_requires_target check (
    status <> 'duplicate' or duplicate_of is not null
  ),
  constraint bug_reports_cannot_duplicate_itself check (
    duplicate_of is null or duplicate_of <> id
  )
);

create table if not exists public.bug_report_events (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.bug_reports(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null
    check (event_type in ('reported', 'status_changed', 'note_added', 'email_sent', 'email_failed')),
  previous_status text check (
    previous_status is null or previous_status in ('reported', 'investigating', 'resolved', 'closed', 'duplicate')
  ),
  new_status text check (
    new_status is null or new_status in ('reported', 'investigating', 'resolved', 'closed', 'duplicate')
  ),
  note text check (note is null or char_length(note) <= 5000),
  details jsonb not null default '{}'::jsonb,
  email_message_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.bug_report_attachments (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.bug_reports(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  storage_path text not null unique,
  original_name text not null check (char_length(btrim(original_name)) between 1 and 255),
  content_type text not null check (char_length(content_type) <= 160),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 5242880),
  created_at timestamptz not null default now()
);

create index if not exists bug_reports_status_created_idx
  on public.bug_reports (status, created_at desc);
create index if not exists bug_reports_organisation_created_idx
  on public.bug_reports (organisation_id, created_at desc);
create index if not exists bug_reports_reporter_created_idx
  on public.bug_reports (reporter_id, created_at desc);
create index if not exists bug_reports_duplicate_idx
  on public.bug_reports (duplicate_of) where duplicate_of is not null;
create index if not exists bug_report_events_report_idx
  on public.bug_report_events (report_id, created_at desc);
create index if not exists bug_report_attachments_report_idx
  on public.bug_report_attachments (report_id, created_at);

alter table public.bug_reports enable row level security;
alter table public.bug_report_events enable row level security;
alter table public.bug_report_attachments enable row level security;

drop policy if exists bug_reports_read_own_or_staff on public.bug_reports;
create policy bug_reports_read_own_or_staff
on public.bug_reports for select to authenticated
using (
  reporter_id = auth.uid()
  or exists (
    select 1 from public.profiles as profile
    where profile.id = auth.uid()
      and profile.active is distinct from false
      and profile.role in ('consultant', 'admin', 'superadmin', 'super_admin')
  )
);

drop policy if exists bug_report_events_read_own_or_staff on public.bug_report_events;
create policy bug_report_events_read_own_or_staff
on public.bug_report_events for select to authenticated
using (
  exists (
    select 1 from public.bug_reports as report
    where report.id = report_id
      and (
        report.reporter_id = auth.uid()
        or exists (
          select 1 from public.profiles as profile
          where profile.id = auth.uid()
            and profile.active is distinct from false
            and profile.role in ('consultant', 'admin', 'superadmin', 'super_admin')
        )
      )
  )
);

drop policy if exists bug_report_attachments_read_own_or_staff on public.bug_report_attachments;
create policy bug_report_attachments_read_own_or_staff
on public.bug_report_attachments for select to authenticated
using (
  exists (
    select 1 from public.bug_reports as report
    where report.id = report_id
      and (
        report.reporter_id = auth.uid()
        or exists (
          select 1 from public.profiles as profile
          where profile.id = auth.uid()
            and profile.active is distinct from false
            and profile.role in ('consultant', 'admin', 'superadmin', 'super_admin')
        )
      )
  )
);

revoke all on public.bug_reports from anon;
revoke all on public.bug_report_events from anon;
revoke all on public.bug_report_attachments from anon;
grant select on public.bug_reports to authenticated;
grant select on public.bug_report_events to authenticated;
grant select on public.bug_report_attachments to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bug-report-attachments',
  'bug-report-attachments',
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

comment on table public.bug_reports is
  'Authenticated CultureXe issue reports with page diagnostics and support workflow status.';
comment on table public.bug_report_events is
  'Immutable audit history for bug report status, notes and email delivery events.';
comment on table public.bug_report_attachments is
  'Metadata for private files uploaded with bug reports.';

notify pgrst, 'reload schema';
