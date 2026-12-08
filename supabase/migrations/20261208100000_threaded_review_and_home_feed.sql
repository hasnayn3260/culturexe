-- Two-way questionnaire review threads and a personal, role-scoped home feed.
-- Existing comments and portal pages remain intact. Replies are attached to a
-- root comment, while feed read state is private to the signed-in profile.

alter table public.survey_review_comments
  add column if not exists parent_comment_id uuid null
    references public.survey_review_comments(id) on delete cascade;

create index if not exists survey_review_comments_parent_idx
  on public.survey_review_comments (parent_comment_id, created_at);

create table if not exists public.home_notification_reads (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  notification_key text not null check (char_length(notification_key) between 3 and 500),
  read_at timestamptz not null default now(),
  primary key (profile_id, notification_key)
);

alter table public.home_notification_reads enable row level security;
revoke all on table public.home_notification_reads from public, anon, authenticated;
grant all on table public.home_notification_reads to service_role;

-- PostgreSQL cannot change a function's OUT-column row type with
-- CREATE OR REPLACE. Drop this signature before recreating it with the new
-- parent_comment_id column; this does not remove any review-comment rows.
drop function if exists public.list_survey_review_comments(uuid);

create or replace function public.list_survey_review_comments(p_survey_id uuid)
returns table (
  id uuid,
  survey_id uuid,
  question_id uuid,
  parent_comment_id uuid,
  body text,
  status text,
  author_name text,
  author_role text,
  created_at timestamptz,
  updated_at timestamptz,
  resolved_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_organisation_id uuid;
begin
  if auth.role() <> 'authenticated' or auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'CX001: Authentication is required.';
  end if;

  select profile.role, profile.org_id
  into v_role, v_organisation_id
  from public.profiles as profile
  where profile.id = auth.uid() and profile.active is not false;

  if v_role = 'organisation_owner' then
    v_organisation_id := public.require_my_organisation_owner_scope();
    if not exists (
      select 1 from public.survey as survey_record
      where survey_record.id = p_survey_id
        and survey_record.org_id = v_organisation_id
        and survey_record.archived_at is null
    ) then
      raise exception using errcode = 'P0001', message = 'CX004: This assessment is not available to your organisation.';
    end if;
  elsif coalesce(v_role, '') not in ('consultant', 'admin', 'superadmin', 'super_admin') then
    raise exception using errcode = 'P0001', message = 'CX003: Survey review access is not available for this account.';
  end if;

  return query
  select
    comment_record.id,
    comment_record.survey_id,
    comment_record.question_id,
    comment_record.parent_comment_id,
    comment_record.body,
    coalesce(root_comment.status, comment_record.status),
    coalesce(author.full_name, author.email, 'CultureXe user'),
    author.role,
    comment_record.created_at,
    comment_record.updated_at,
    coalesce(root_comment.resolved_at, comment_record.resolved_at)
  from public.survey_review_comments as comment_record
  join public.profiles as author on author.id = comment_record.author_profile_id
  left join public.survey_review_comments as root_comment
    on root_comment.id = comment_record.parent_comment_id
  where comment_record.survey_id = p_survey_id
  order by comment_record.created_at;
end;
$$;

create or replace function public.reply_survey_review_comment(
  p_parent_comment_id uuid,
  p_body text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_parent public.survey_review_comments%rowtype;
  v_root public.survey_review_comments%rowtype;
  v_role text;
  v_organisation_id uuid;
  v_body text := btrim(coalesce(p_body, ''));
  v_reply_id uuid;
begin
  if auth.role() <> 'authenticated' or auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'CX001: Authentication is required.';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 4000 then
    raise exception using errcode = 'P0001', message = 'CX004: Enter a reply between 1 and 4,000 characters.';
  end if;

  select * into v_parent
  from public.survey_review_comments
  where id = p_parent_comment_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'CX004: The review comment could not be found.';
  end if;

  if v_parent.parent_comment_id is null then
    v_root := v_parent;
  else
    select * into v_root
    from public.survey_review_comments
    where id = v_parent.parent_comment_id;
  end if;

  select profile.role, profile.org_id
  into v_role, v_organisation_id
  from public.profiles as profile
  where profile.id = auth.uid() and profile.active is not false;

  if v_role = 'organisation_owner' then
    v_organisation_id := public.require_my_organisation_owner_scope();
    if not exists (
      select 1 from public.survey as survey_record
      where survey_record.id = v_root.survey_id
        and survey_record.org_id = v_organisation_id
        and survey_record.archived_at is null
    ) then
      raise exception using errcode = 'P0001', message = 'CX004: This review thread is not available to your organisation.';
    end if;
  elsif coalesce(v_role, '') not in ('consultant', 'admin', 'superadmin', 'super_admin') then
    raise exception using errcode = 'P0001', message = 'CX003: Survey review access is not available for this account.';
  end if;

  insert into public.survey_review_comments (
    survey_id, question_id, parent_comment_id, author_profile_id, body, status
  ) values (
    v_root.survey_id, v_root.question_id, v_root.id, auth.uid(), v_body, 'open'
  ) returning id into v_reply_id;

  update public.survey_review_comments
  set status = 'open', resolved_at = null, resolved_by = null, updated_at = now()
  where id = v_root.id;

  return v_reply_id;
end;
$$;

create or replace function public.set_survey_review_comment_resolved(
  p_comment_id uuid,
  p_resolved boolean
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_root_id uuid;
begin
  select profile.role into v_role
  from public.profiles as profile
  where profile.id = auth.uid() and profile.active is not false;

  if auth.role() <> 'authenticated'
    or coalesce(v_role, '') not in ('consultant', 'admin', 'superadmin', 'super_admin')
  then
    raise exception using errcode = 'P0001', message = 'CX003: Staff access is required to resolve review comments.';
  end if;

  select coalesce(comment_record.parent_comment_id, comment_record.id)
  into v_root_id
  from public.survey_review_comments as comment_record
  where comment_record.id = p_comment_id;
  if v_root_id is null then
    raise exception using errcode = 'P0001', message = 'CX004: The review comment could not be found.';
  end if;

  update public.survey_review_comments
  set
    status = case when p_resolved then 'resolved' else 'open' end,
    resolved_at = case when p_resolved then now() else null end,
    resolved_by = case when p_resolved then auth.uid() else null end,
    updated_at = now()
  where id = v_root_id;
end;
$$;

create or replace function public.list_my_home_feed()
returns table (
  notification_key text,
  kind text,
  title text,
  message text,
  occurred_at timestamptz,
  due_at timestamptz,
  destination_type text,
  destination_id uuid,
  survey_id uuid,
  question_id uuid,
  organisation_id uuid,
  is_read boolean,
  priority text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_org_id uuid;
  v_is_staff boolean;
begin
  if auth.role() <> 'authenticated' or auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'CX001: Authentication is required.';
  end if;

  select profile.role, profile.org_id
  into v_role, v_org_id
  from public.profiles as profile
  where profile.id = auth.uid() and profile.active is not false;
  v_is_staff := coalesce(v_role, '') in ('consultant', 'admin', 'superadmin', 'super_admin');

  return query
  with feed as (
    select
      'review:' || comment_record.id::text as notification_key,
      'comment'::text as kind,
      'Questionnaire review comment'::text as title,
      left(comment_record.body, 280)::text as message,
      comment_record.created_at as occurred_at,
      null::timestamptz as due_at,
      'review-comment'::text as destination_type,
      comment_record.id as destination_id,
      comment_record.survey_id,
      comment_record.question_id,
      survey_record.org_id as organisation_id,
      'high'::text as priority
    from public.survey_review_comments as comment_record
    join public.survey as survey_record on survey_record.id = comment_record.survey_id
    join public.survey_review_comments as root_comment
      on root_comment.id = coalesce(comment_record.parent_comment_id, comment_record.id)
    join public.profiles as author on author.id = comment_record.author_profile_id
    where root_comment.status = 'open'
      and comment_record.author_profile_id <> auth.uid()
      and (
        (v_is_staff and author.role = 'organisation_owner')
        or (v_role = 'organisation_owner' and survey_record.org_id = v_org_id and author.role in ('consultant', 'admin', 'superadmin', 'super_admin'))
      )

    union all

    select
      'bug:' || report.id::text || ':' || extract(epoch from report.updated_at)::bigint::text,
      'issue',
      'Unresolved issue ' || 'BUG-' || lpad(report.report_number::text, 5, '0'),
      report.summary,
      report.updated_at,
      null::timestamptz,
      case when v_is_staff then 'reported-issue' else 'my-issue' end,
      report.id,
      null::uuid,
      null::uuid,
      report.organisation_id,
      case when report.severity = 'blocking' then 'urgent' else 'high' end
    from public.bug_reports as report
    where report.archived_at is null
      and report.status in ('reported', 'investigating')
      and (v_is_staff or report.reporter_id = auth.uid())

    union all

    select
      'feature:' || request.id::text || ':' || extract(epoch from request.updated_at)::bigint::text,
      'feature',
      case when request.status = 'planned' then 'Planned feature' else 'Feature suggestion update' end,
      request.title,
      request.updated_at,
      null::timestamptz,
      case when v_is_staff then 'feature-request' else 'my-feature-request' end,
      request.id,
      null::uuid,
      null::uuid,
      request.organisation_id,
      case when request.status = 'planned' then 'high' else 'normal' end
    from public.feature_requests as request
    where request.archived_at is null
      and request.status in ('submitted', 'under_review', 'planned')
      and (v_is_staff or request.requester_id = auth.uid())

    union all

    select
      'news:' || update_record.id::text,
      'news',
      update_record.title,
      update_record.summary,
      update_record.published_at,
      null::timestamptz,
      'news-update',
      update_record.id,
      null::uuid,
      null::uuid,
      target.organisation_id,
      'normal'
    from public.news_updates as update_record
    join public.news_update_organisations as target on target.news_update_id = update_record.id
    where update_record.published
      and update_record.published_at <= now()
      and (v_is_staff or target.organisation_id = v_org_id)

    union all

    select
      'survey-close:' || survey_record.id::text || ':' || extract(epoch from survey_record.live_end)::bigint::text,
      'deadline',
      'Survey closing soon',
      survey_record.title,
      now(),
      survey_record.live_end,
      'survey',
      survey_record.id,
      survey_record.id,
      null::uuid,
      survey_record.org_id,
      case when survey_record.live_end <= now() + interval '2 days' then 'urgent' else 'high' end
    from public.survey as survey_record
    where survey_record.archived_at is null
      and survey_record.live_end > now()
      and survey_record.live_end <= now() + interval '14 days'
      and (
        v_is_staff
        or (v_role = 'organisation_owner' and survey_record.org_id = v_org_id)
        or exists (
          select 1 from public.survey_respondents as assignment
          where assignment.survey_id = survey_record.id
            and (assignment.user_id = auth.uid() or lower(assignment.email) = lower(coalesce(auth.email(), '')))
        )
      )

    union all

    select
      'survey-open:' || survey_record.id::text || ':' || extract(epoch from survey_record.live_start)::bigint::text,
      'deadline',
      'Survey starts soon',
      survey_record.title,
      now(),
      survey_record.live_start,
      'survey',
      survey_record.id,
      survey_record.id,
      null::uuid,
      survey_record.org_id,
      'normal'
    from public.survey as survey_record
    where survey_record.archived_at is null
      and survey_record.live_start > now()
      and survey_record.live_start <= now() + interval '14 days'
      and (
        v_is_staff
        or (v_role = 'organisation_owner' and survey_record.org_id = v_org_id)
        or exists (
          select 1 from public.survey_respondents as assignment
          where assignment.survey_id = survey_record.id
            and (assignment.user_id = auth.uid() or lower(assignment.email) = lower(coalesce(auth.email(), '')))
        )
      )
  )
  select
    feed.notification_key,
    feed.kind,
    feed.title,
    feed.message,
    feed.occurred_at,
    feed.due_at,
    feed.destination_type,
    feed.destination_id,
    feed.survey_id,
    feed.question_id,
    feed.organisation_id,
    (reads.notification_key is not null) as is_read,
    feed.priority
  from feed
  left join public.home_notification_reads as reads
    on reads.profile_id = auth.uid() and reads.notification_key = feed.notification_key
  order by
    case feed.priority when 'urgent' then 0 when 'high' then 1 else 2 end,
    coalesce(feed.due_at, feed.occurred_at) desc
  limit 100;
end;
$$;

create or replace function public.mark_home_notification_read(p_notification_key text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.role() <> 'authenticated' or auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'CX001: Authentication is required.';
  end if;
  if char_length(coalesce(p_notification_key, '')) not between 3 and 500 then
    raise exception using errcode = 'P0001', message = 'CX004: The notification reference is invalid.';
  end if;
  insert into public.home_notification_reads (profile_id, notification_key, read_at)
  values (auth.uid(), p_notification_key, now())
  on conflict (profile_id, notification_key) do update set read_at = excluded.read_at;
end;
$$;

create or replace function public.mark_all_home_notifications_read()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.role() <> 'authenticated' or auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'CX001: Authentication is required.';
  end if;
  insert into public.home_notification_reads (profile_id, notification_key, read_at)
  select auth.uid(), feed.notification_key, now()
  from public.list_my_home_feed() as feed
  group by feed.notification_key
  on conflict (profile_id, notification_key) do update set read_at = excluded.read_at;
end;
$$;

revoke all on function public.list_survey_review_comments(uuid) from public, anon;
revoke all on function public.reply_survey_review_comment(uuid, text) from public, anon;
revoke all on function public.set_survey_review_comment_resolved(uuid, boolean) from public, anon;
revoke all on function public.list_my_home_feed() from public, anon;
revoke all on function public.mark_home_notification_read(text) from public, anon;
revoke all on function public.mark_all_home_notifications_read() from public, anon;
grant execute on function public.list_survey_review_comments(uuid) to authenticated, service_role;
grant execute on function public.reply_survey_review_comment(uuid, text) to authenticated, service_role;
grant execute on function public.set_survey_review_comment_resolved(uuid, boolean) to authenticated, service_role;
grant execute on function public.list_my_home_feed() to authenticated, service_role;
grant execute on function public.mark_home_notification_read(text) to authenticated, service_role;
grant execute on function public.mark_all_home_notifications_read() to authenticated, service_role;

notify pgrst, 'reload schema';
