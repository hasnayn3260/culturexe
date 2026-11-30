-- CXW-21: first-party survey engagement analytics.
--
-- Postmark remains the delivery provider, but its webhook events are copied into
-- an append-only CultureXe ledger so analytics can be joined to the exact
-- organisation, survey and respondent. The ledger stores no email body, survey
-- token, raw link, IP address or raw Postmark payload.

create table if not exists public.survey_email_messages (
  postmark_message_id text primary key,
  organisation_id uuid not null
    references public.organisations(id) on delete cascade,
  survey_id uuid not null
    references public.survey(id) on delete cascade,
  respondent_id uuid not null,
  email_type text not null,
  tag text,
  message_stream text,
  accepted_at timestamptz not null default now(),
  delivered_at timestamptz,
  first_opened_at timestamptz,
  first_clicked_at timestamptz,
  bounced_at timestamptz,
  spam_complaint_at timestamptz,
  last_event_at timestamptz,
  created_at timestamptz not null default now(),
  constraint survey_email_messages_type_check
    check (email_type in ('invitation', 'reminder', 'receipt')),
  constraint survey_email_messages_respondent_survey_fkey
    foreign key (respondent_id, survey_id)
    references public.survey_respondents(id, survey_id)
    on delete cascade
);

create index if not exists survey_email_messages_scope_idx
  on public.survey_email_messages (organisation_id, survey_id, accepted_at desc);

create index if not exists survey_email_messages_respondent_idx
  on public.survey_email_messages (respondent_id, accepted_at desc);

create table if not exists public.survey_email_events (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  postmark_message_id text not null
    references public.survey_email_messages(postmark_message_id) on delete cascade,
  event_type text not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb,
  constraint survey_email_events_type_check
    check (event_type in (
      'delivery',
      'open',
      'click',
      'bounce',
      'spam_complaint',
      'subscription_change'
    )),
  constraint survey_email_events_details_object_check
    check (jsonb_typeof(details) = 'object')
);

create index if not exists survey_email_events_message_time_idx
  on public.survey_email_events (postmark_message_id, occurred_at desc);

create index if not exists survey_email_events_type_time_idx
  on public.survey_email_events (event_type, occurred_at desc);

alter table public.survey_email_messages enable row level security;
alter table public.survey_email_events enable row level security;

create or replace function public.can_read_survey_engagement()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.active is true
      and profile.role in ('consultant', 'admin', 'superadmin', 'super_admin')
  );
$$;

drop policy if exists survey_email_messages_staff_read
  on public.survey_email_messages;
create policy survey_email_messages_staff_read
on public.survey_email_messages
for select
to authenticated
using (public.can_read_survey_engagement());

drop policy if exists survey_email_events_staff_read
  on public.survey_email_events;
create policy survey_email_events_staff_read
on public.survey_email_events
for select
to authenticated
using (public.can_read_survey_engagement());

revoke all on table public.survey_email_messages from public, anon, authenticated;
revoke all on table public.survey_email_events from public, anon, authenticated;
grant select on table public.survey_email_messages to authenticated;
grant select on table public.survey_email_events to authenticated;
grant all on table public.survey_email_messages to service_role;
grant all on table public.survey_email_events to service_role;

revoke all on function public.can_read_survey_engagement() from public, anon;
grant execute on function public.can_read_survey_engagement() to authenticated, service_role;

-- Called by the authorised invitation, reminder and receipt endpoints after
-- Postmark accepts a message. Replays are safe and cannot change message scope.
create or replace function public.record_survey_email_message(
  p_postmark_message_id text,
  p_organisation_id uuid,
  p_survey_id uuid,
  p_respondent_id uuid,
  p_email_type text,
  p_tag text default null,
  p_message_stream text default null,
  p_accepted_at timestamptz default now()
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(p_postmark_message_id), '') is null then
    raise exception 'A Postmark message identifier is required.';
  end if;

  if p_email_type not in ('invitation', 'reminder', 'receipt') then
    raise exception 'Unsupported survey email type.';
  end if;

  if not exists (
    select 1
    from public.survey as survey_row
    join public.survey_respondents as respondent
      on respondent.survey_id = survey_row.id
     and respondent.id = p_respondent_id
    where survey_row.id = p_survey_id
      and survey_row.org_id = p_organisation_id
  ) then
    raise exception 'The survey email scope is invalid.';
  end if;

  insert into public.survey_email_messages (
    postmark_message_id,
    organisation_id,
    survey_id,
    respondent_id,
    email_type,
    tag,
    message_stream,
    accepted_at
  )
  values (
    btrim(p_postmark_message_id),
    p_organisation_id,
    p_survey_id,
    p_respondent_id,
    p_email_type,
    nullif(btrim(p_tag), ''),
    nullif(btrim(p_message_stream), ''),
    coalesce(p_accepted_at, now())
  )
  on conflict (postmark_message_id) do nothing;

  if not exists (
    select 1
    from public.survey_email_messages as message
    where message.postmark_message_id = btrim(p_postmark_message_id)
      and message.organisation_id = p_organisation_id
      and message.survey_id = p_survey_id
      and message.respondent_id = p_respondent_id
      and message.email_type = p_email_type
  ) then
    raise exception 'The Postmark message identifier is already linked to another survey email.';
  end if;

  return btrim(p_postmark_message_id);
end;
$$;

-- Called by the Postmark webhook endpoint. event_key is the Postmark trace ID
-- when present, otherwise a deterministic digest of the safe event fields.
create or replace function public.record_survey_email_event(
  p_event_key text,
  p_postmark_message_id text,
  p_event_type text,
  p_occurred_at timestamptz,
  p_details jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted boolean := false;
  v_occurred_at timestamptz := coalesce(p_occurred_at, now());
begin
  if nullif(btrim(p_event_key), '') is null then
    raise exception 'An email event identifier is required.';
  end if;

  if p_event_type not in (
    'delivery',
    'open',
    'click',
    'bounce',
    'spam_complaint',
    'subscription_change'
  ) then
    raise exception 'Unsupported survey email event type.';
  end if;

  if jsonb_typeof(coalesce(p_details, '{}'::jsonb)) <> 'object' then
    raise exception 'Survey email event details must be a JSON object.';
  end if;

  insert into public.survey_email_events (
    event_key,
    postmark_message_id,
    event_type,
    occurred_at,
    details
  )
  values (
    btrim(p_event_key),
    btrim(p_postmark_message_id),
    p_event_type,
    v_occurred_at,
    coalesce(p_details, '{}'::jsonb)
  )
  on conflict (event_key) do nothing
  returning true into v_inserted;

  if v_inserted then
    update public.survey_email_messages as message
    set
      delivered_at = case
        when p_event_type = 'delivery' then coalesce(message.delivered_at, v_occurred_at)
        else message.delivered_at
      end,
      first_opened_at = case
        when p_event_type = 'open' then coalesce(message.first_opened_at, v_occurred_at)
        else message.first_opened_at
      end,
      first_clicked_at = case
        when p_event_type = 'click' then coalesce(message.first_clicked_at, v_occurred_at)
        else message.first_clicked_at
      end,
      bounced_at = case
        when p_event_type = 'bounce' then coalesce(message.bounced_at, v_occurred_at)
        else message.bounced_at
      end,
      spam_complaint_at = case
        when p_event_type = 'spam_complaint' then coalesce(message.spam_complaint_at, v_occurred_at)
        else message.spam_complaint_at
      end,
      last_event_at = greatest(coalesce(message.last_event_at, v_occurred_at), v_occurred_at)
    where message.postmark_message_id = btrim(p_postmark_message_id);
  end if;

  return v_inserted;
end;
$$;

revoke all on function public.record_survey_email_message(
  text, uuid, uuid, uuid, text, text, text, timestamptz
) from public, anon, authenticated;
grant execute on function public.record_survey_email_message(
  text, uuid, uuid, uuid, text, text, text, timestamptz
) to service_role;

revoke all on function public.record_survey_email_event(
  text, text, text, timestamptz, jsonb
) from public, anon, authenticated;
grant execute on function public.record_survey_email_event(
  text, text, text, timestamptz, jsonb
) to service_role;

create or replace function public.list_survey_engagement_funnel(
  p_organisation_id uuid default null,
  p_survey_id uuid default null
)
returns table (
  assigned_count bigint,
  email_sent_count bigint,
  delivered_count bigint,
  opened_count bigint,
  clicked_count bigint,
  accessed_count bigint,
  started_count bigint,
  completed_count bigint,
  abandoned_count bigint,
  repeat_access_count bigint,
  bounced_count bigint,
  spam_complaint_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.can_read_survey_engagement() then
    raise exception 'Staff access is required to view survey engagement analytics.'
      using errcode = '42501';
  end if;

  if p_survey_id is not null and not exists (
    select 1
    from public.survey as selected_survey
    where selected_survey.id = p_survey_id
      and (p_organisation_id is null or selected_survey.org_id = p_organisation_id)
  ) then
    raise exception 'The selected survey does not belong to the selected organisation.';
  end if;

  return query
  with eligible as (
    select respondent.id
    from public.survey_respondents as respondent
    join public.survey as survey_row on survey_row.id = respondent.survey_id
    where (p_organisation_id is null or survey_row.org_id = p_organisation_id)
      and (p_survey_id is null or survey_row.id = p_survey_id)
  ),
  email_summary as (
    select
      message.respondent_id,
      bool_or(message.email_type in ('invitation', 'reminder')) as sent,
      bool_or(message.delivered_at is not null) as delivered,
      bool_or(message.first_opened_at is not null) as opened,
      bool_or(message.first_clicked_at is not null) as clicked,
      bool_or(message.bounced_at is not null) as bounced,
      bool_or(message.spam_complaint_at is not null) as spam_complaint
    from public.survey_email_messages as message
    join eligible on eligible.id = message.respondent_id
    where message.email_type in ('invitation', 'reminder')
    group by message.respondent_id
  ),
  respondent_summary as (
    select
      respondent.id,
      respondent.access_count > 0 as accessed,
      respondent.started_at is not null as started,
      response.id is not null or respondent.submitted_at is not null as completed,
      respondent.access_count > 1 as repeated
    from public.survey_respondents as respondent
    join eligible on eligible.id = respondent.id
    left join public.survey_responses as response
      on response.respondent_id = respondent.id
  )
  select
    count(*)::bigint,
    count(*) filter (where coalesce(email_summary.sent, false))::bigint,
    count(*) filter (where coalesce(email_summary.delivered, false))::bigint,
    count(*) filter (where coalesce(email_summary.opened, false))::bigint,
    count(*) filter (where coalesce(email_summary.clicked, false))::bigint,
    count(*) filter (where respondent_summary.accessed)::bigint,
    count(*) filter (where respondent_summary.started)::bigint,
    count(*) filter (where respondent_summary.completed)::bigint,
    count(*) filter (
      where respondent_summary.accessed and not respondent_summary.completed
    )::bigint,
    count(*) filter (where respondent_summary.repeated)::bigint,
    count(*) filter (where coalesce(email_summary.bounced, false))::bigint,
    count(*) filter (where coalesce(email_summary.spam_complaint, false))::bigint
  from respondent_summary
  left join email_summary on email_summary.respondent_id = respondent_summary.id;
end;
$$;

revoke all on function public.list_survey_engagement_funnel(uuid, uuid)
  from public, anon;
grant execute on function public.list_survey_engagement_funnel(uuid, uuid)
  to authenticated, service_role;

comment on table public.survey_email_messages is
  'Survey email send ledger keyed by the Postmark message ID and scoped to one respondent.';
comment on table public.survey_email_events is
  'Append-only, idempotent ledger of safe Postmark survey email engagement events.';
comment on function public.list_survey_engagement_funnel(uuid, uuid) is
  'Returns staff-only respondent funnel counts for an optional organisation and survey scope.';

notify pgrst, 'reload schema';
