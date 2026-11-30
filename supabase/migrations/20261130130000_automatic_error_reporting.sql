-- Store automatically detected frontend and request/backend failures in the
-- existing support queue without generating reporter or support emails.

alter table public.bug_reports
  add column if not exists occurrence_count bigint not null default 1
    check (occurrence_count > 0),
  add column if not exists first_seen_at timestamptz not null default now(),
  add column if not exists last_seen_at timestamptz not null default now();

update public.bug_reports
set first_seen_at = created_at,
    last_seen_at = greatest(created_at, occurred_at)
where source in ('button', 'context-menu');

alter table public.bug_reports
  drop constraint if exists bug_reports_source_check;

alter table public.bug_reports
  add constraint bug_reports_source_check check (
    source in ('button', 'context-menu', 'automatic-frontend', 'automatic-backend')
  );

alter table public.bug_report_events
  drop constraint if exists bug_report_events_event_type_check;

alter table public.bug_report_events
  add constraint bug_report_events_event_type_check check (
    event_type in (
      'reported', 'automatic_occurrence', 'status_changed', 'note_added',
      'email_sent', 'email_failed'
    )
  );

create unique index if not exists bug_reports_automatic_fingerprint_key
  on public.bug_reports (source, fingerprint)
  where source in ('automatic-frontend', 'automatic-backend');

create index if not exists bug_reports_last_seen_idx
  on public.bug_reports (last_seen_at desc)
  where source in ('automatic-frontend', 'automatic-backend');

comment on column public.bug_reports.occurrence_count is
  'Number of times the same automatically fingerprinted failure has been observed.';
comment on column public.bug_reports.first_seen_at is
  'First occurrence time for manual or automatically detected reports.';
comment on column public.bug_reports.last_seen_at is
  'Most recent occurrence time; updated when an automatic error repeats.';
