-- Keep resolved development and test incidents available for audit without
-- allowing them to dominate the active support queue.

alter table public.bug_reports
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references public.profiles(id) on delete set null;

create index if not exists bug_reports_archive_created_idx
  on public.bug_reports (archived_at, created_at desc);

alter table public.bug_report_events
  drop constraint if exists bug_report_events_event_type_check;

alter table public.bug_report_events
  add constraint bug_report_events_event_type_check check (
    event_type in (
      'reported', 'automatic_occurrence', 'status_changed', 'note_added',
      'email_sent', 'email_failed', 'archived', 'restored'
    )
  );

comment on column public.bug_reports.archived_at is
  'When set, hides the issue from the current support queue without deleting its report or history.';
comment on column public.bug_reports.archived_by is
  'Staff profile that last archived the report; cleared when the report is restored.';

notify pgrst, 'reload schema';
