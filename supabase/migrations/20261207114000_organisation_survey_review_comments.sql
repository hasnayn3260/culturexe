-- CXW-28: read-only organisation-owner questionnaire review comments.
-- Owners can comment on questions in their own organisation's assessments.
-- Staff can read and resolve those comments without exposing responses or
-- granting owners any survey-management capability.

create table if not exists public.survey_review_comments (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.survey(id) on delete cascade,
  question_id uuid not null references public.survey_questions(id) on delete cascade,
  author_profile_id uuid not null references public.profiles(id) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz null,
  resolved_by uuid null references public.profiles(id) on delete set null
);

create index if not exists survey_review_comments_survey_idx
  on public.survey_review_comments (survey_id, created_at);
create index if not exists survey_review_comments_question_idx
  on public.survey_review_comments (question_id, created_at);

alter table public.survey_review_comments enable row level security;
revoke all on table public.survey_review_comments from public, anon, authenticated;
grant all on table public.survey_review_comments to service_role;

create or replace function public.list_survey_review_comments(p_survey_id uuid)
returns table (
  id uuid,
  survey_id uuid,
  question_id uuid,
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
  where profile.id = auth.uid()
    and profile.active is not false;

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
    comment_record.body,
    comment_record.status,
    coalesce(author.full_name, author.email, 'CultureXe user'),
    author.role,
    comment_record.created_at,
    comment_record.updated_at,
    comment_record.resolved_at
  from public.survey_review_comments as comment_record
  join public.profiles as author on author.id = comment_record.author_profile_id
  where comment_record.survey_id = p_survey_id
  order by comment_record.created_at;
end;
$$;

create or replace function public.add_survey_review_comment(
  p_survey_id uuid,
  p_question_id uuid,
  p_body text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_organisation_id uuid;
  v_comment_id uuid;
  v_body text := btrim(coalesce(p_body, ''));
begin
  if auth.role() <> 'authenticated' or auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'CX001: Authentication is required.';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 4000 then
    raise exception using errcode = 'P0001', message = 'CX004: Enter a review comment between 1 and 4,000 characters.';
  end if;

  select profile.role, profile.org_id
  into v_role, v_organisation_id
  from public.profiles as profile
  where profile.id = auth.uid()
    and profile.active is not false;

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

  if not exists (
    select 1 from public.survey_questions as question
    where question.id = p_question_id and question.survey_id = p_survey_id
  ) then
    raise exception using errcode = 'P0001', message = 'CX004: The selected question does not belong to this assessment.';
  end if;

  insert into public.survey_review_comments (
    survey_id, question_id, author_profile_id, body
  ) values (
    p_survey_id, p_question_id, auth.uid(), v_body
  ) returning id into v_comment_id;

  return v_comment_id;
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
begin
  select profile.role into v_role
  from public.profiles as profile
  where profile.id = auth.uid() and profile.active is not false;

  if auth.role() <> 'authenticated'
    or coalesce(v_role, '') not in ('consultant', 'admin', 'superadmin', 'super_admin')
  then
    raise exception using errcode = 'P0001', message = 'CX003: Staff access is required to resolve review comments.';
  end if;

  update public.survey_review_comments
  set
    status = case when p_resolved then 'resolved' else 'open' end,
    resolved_at = case when p_resolved then now() else null end,
    resolved_by = case when p_resolved then auth.uid() else null end,
    updated_at = now()
  where id = p_comment_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'CX004: The review comment could not be found.';
  end if;
end;
$$;

revoke all on function public.list_survey_review_comments(uuid) from public, anon;
revoke all on function public.add_survey_review_comment(uuid, uuid, text) from public, anon;
revoke all on function public.set_survey_review_comment_resolved(uuid, boolean) from public, anon;
grant execute on function public.list_survey_review_comments(uuid) to authenticated, service_role;
grant execute on function public.add_survey_review_comment(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.set_survey_review_comment_resolved(uuid, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';

