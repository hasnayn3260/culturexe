


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE OR REPLACE FUNCTION "public"."add_survey_review_comment"("p_survey_id" "uuid", "p_question_id" "uuid", "p_body" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."add_survey_review_comment"("p_survey_id" "uuid", "p_question_id" "uuid", "p_body" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_manage_result_themes"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select auth.uid() is not null and exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.role in ('consultant', 'admin', 'superadmin', 'super_admin')
  );
$$;


ALTER FUNCTION "public"."can_manage_result_themes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_read_news_update"("p_news_update_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select auth.uid() is not null and exists (
    select 1
    from public.news_updates as update_record
    join public.news_update_organisations as target
      on target.news_update_id = update_record.id
    where update_record.id = p_news_update_id
      and update_record.published
      and update_record.published_at <= now()
      and (
        target.organisation_id = (
          select profile.org_id
          from public.profiles as profile
          where profile.id = auth.uid()
        )
        or exists (
          select 1
          from public.profiles as profile
          where profile.id = auth.uid()
            and profile.role in ('superadmin', 'super_admin')
            and coalesce(profile.active, true)
        )
      )
  );
$$;


ALTER FUNCTION "public"."can_read_news_update"("p_news_update_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_read_news_update"("p_news_update_id" "uuid") IS 'Checks whether the signed-in user may read a published organisation-targeted update.';



CREATE OR REPLACE FUNCTION "public"."can_read_survey_engagement"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.active is true
      and profile.role in ('consultant', 'admin', 'superadmin', 'super_admin')
  );
$$;


ALTER FUNCTION "public"."can_read_survey_engagement"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."claim_onboarding_email_jobs"("p_limit" integer DEFAULT 25) RETURNS TABLE("id" "uuid", "user_id" "uuid", "attempts" integer)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."claim_onboarding_email_jobs"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."client_email_mfa_verified"() RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_role text;
  v_session_id uuid;
begin
  if auth.role() <> 'authenticated' then
    return true;
  end if;

  select profile.role
  into v_role
  from public.profiles as profile
  where profile.id = auth.uid();

  if v_role not in ('client', 'organisation_owner') then
    return true;
  end if;

  begin
    v_session_id := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  exception when invalid_text_representation then
    return false;
  end;

  if v_session_id is null then
    return false;
  end if;

  return exists (
    select 1
    from public.client_email_mfa_sessions as mfa
    where mfa.user_id = auth.uid()
      and mfa.auth_session_id = v_session_id
      and mfa.verified_at is not null
      and mfa.verification_expires_at > now()
  );
end;
$$;


ALTER FUNCTION "public"."client_email_mfa_verified"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_client_email_mfa"() RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_role text;
  v_must_change_password boolean;
  v_path text := current_setting('request.path', true);
  v_method text := upper(coalesce(current_setting('request.method', true), ''));
begin
  if auth.role() <> 'authenticated' then
    return;
  end if;

  select profile.role, profile.must_change_password
  into v_role, v_must_change_password
  from public.profiles as profile
  where profile.id = auth.uid();

  if v_method = 'GET' and v_path = '/profiles' then
    return;
  end if;
  if v_must_change_password then
    raise exception using errcode = 'P0001', message = 'Complete temporary password setup before continuing.';
  end if;
  if v_role not in ('client', 'organisation_owner') then
    return;
  end if;
  if not public.client_email_mfa_verified() then
    raise exception using
      errcode = 'P0001',
      message = 'CX008: Email verification is required for this session.';
  end if;
end;
$$;


ALTER FUNCTION "public"."enforce_client_email_mfa"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_profile_privilege_lock"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  caller_role text;
BEGIN
  -- Service role / SQL editor (no end-user JWT) is fully trusted.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT role INTO caller_role FROM public.profiles WHERE id = auth.uid();

  -- Superadmins and consultants may legitimately manage these fields.
  IF caller_role IN ('superadmin', 'consultant') THEN
    RETURN NEW;
  END IF;

  -- Everyone else: privilege columns are frozen to their previous values.
  NEW.role   := OLD.role;
  NEW.org_id := OLD.org_id;
  NEW.active := OLD.active;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."enforce_profile_privilege_lock"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."finalize_respondent_on_response"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  update public.survey_respondents
  set
    used = true,

    -- Preserve the first final submission timestamp.
    submitted_at = coalesce(
      submitted_at,
      new.submitted_at,
      now()
    ),

    -- Preserve the original start. If no start exists because of a race,
    -- use submission time and record a zero-second duration.
    started_at = coalesce(
      started_at,
      new.submitted_at,
      now()
    ),

    completion_duration_seconds = case
      when coalesce(
        submitted_at,
        new.submitted_at,
        now()
      ) >= coalesce(
        started_at,
        new.submitted_at,
        now()
      )
      then floor(
        extract(
          epoch from (
            coalesce(
              submitted_at,
              new.submitted_at,
              now()
            )
            -
            coalesce(
              started_at,
              new.submitted_at,
              now()
            )
          )
        )
      )::integer
      else 0
    end,

    draft_answers = null,
    draft_saved_at = null
  where id = new.respondent_id;

  return new;
end;
$$;


ALTER FUNCTION "public"."finalize_respondent_on_response"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."finalize_respondent_on_response"() IS 'Marks a respondent submitted and removes redundant draft data whenever the final response is committed.';



CREATE OR REPLACE FUNCTION "public"."get_email_by_username"("p_username" "text") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  SELECT email
  FROM   public.profiles
  WHERE  lower(username) = lower(p_username)
  LIMIT  1;
$$;


ALTER FUNCTION "public"."get_email_by_username"("p_username" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_my_org"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  SELECT org_id FROM profiles WHERE id = auth.uid()
$$;


ALTER FUNCTION "public"."get_my_org"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_my_organisation_owner_dashboard"() RETURNS TABLE("organisation_id" "uuid", "organisation_name" "text", "total_people" bigint, "active_people" bigint, "total_assessments" bigint, "live_assessments" bigint, "scheduled_assessments" bigint, "closed_assessments" bigint, "total_assignments" bigint, "started_assignments" bigint, "completed_assignments" bigint, "completion_rate" numeric)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_organisation_id uuid := public.require_my_organisation_owner_scope();
begin
  return query
  with people as (
    select
      count(*) filter (where profile.role <> 'superadmin')::bigint as total_people,
      count(*) filter (
        where profile.role <> 'superadmin'
          and profile.active is not false
      )::bigint as active_people
    from public.profiles as profile
    where profile.org_id = v_organisation_id
  ),
  assessments as (
    select
      count(*)::bigint as total_assessments,
      count(*) filter (
        where survey_record.status = 'live'
          or (
            survey_record.live_start is not null
            and survey_record.live_start <= now()
            and (survey_record.live_end is null or survey_record.live_end > now())
          )
      )::bigint as live_assessments,
      count(*) filter (
        where survey_record.status = 'scheduled'
          or (survey_record.live_start is not null and survey_record.live_start > now())
      )::bigint as scheduled_assessments,
      count(*) filter (
        where survey_record.status = 'closed'
          or (survey_record.live_end is not null and survey_record.live_end <= now())
      )::bigint as closed_assessments
    from public.survey as survey_record
    where survey_record.org_id = v_organisation_id
      and survey_record.archived_at is null
  ),
  participation as (
    select
      count(respondent.id)::bigint as total_assignments,
      count(respondent.id) filter (
        where respondent.started_at is not null
          or respondent.submitted_at is not null
      )::bigint as started_assignments,
      count(respondent.id) filter (
        where respondent.submitted_at is not null
      )::bigint as completed_assignments
    from public.survey as survey_record
    left join public.survey_respondents as respondent
      on respondent.survey_id = survey_record.id
    where survey_record.org_id = v_organisation_id
      and survey_record.archived_at is null
  )
  select
    organisation.id,
    organisation.name,
    people.total_people,
    people.active_people,
    assessments.total_assessments,
    assessments.live_assessments,
    assessments.scheduled_assessments,
    assessments.closed_assessments,
    participation.total_assignments,
    participation.started_assignments,
    participation.completed_assignments,
    case
      when participation.total_assignments = 0 then 0::numeric
      else round(
        participation.completed_assignments::numeric
        * 100
        / participation.total_assignments::numeric,
        1
      )
    end
  from public.organisations as organisation
  cross join people
  cross join assessments
  cross join participation
  where organisation.id = v_organisation_id;
end;
$$;


ALTER FUNCTION "public"."get_my_organisation_owner_dashboard"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_my_role"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  SELECT role FROM profiles WHERE id = auth.uid()
$$;


ALTER FUNCTION "public"."get_my_role"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_open_survey_bundle"("p_open_token" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'survey', to_jsonb(survey_record),
    'questions', coalesce((
      select jsonb_agg(to_jsonb(question) order by question.order_num)
      from public.survey_questions as question
      where question.survey_id = survey_record.id
    ), '[]'::jsonb)
  )
  from public.survey as survey_record
  where survey_record.open_link_token = p_open_token
    and survey_record.open_link_enabled
  limit 1;
$$;


ALTER FUNCTION "public"."get_open_survey_bundle"("p_open_token" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."get_open_survey_bundle"("p_open_token" "uuid") IS 'Returns one enabled open-link survey and its questionnaire by unguessable open token.';



CREATE OR REPLACE FUNCTION "public"."get_survey_assignment_bundle"("p_token" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'respondent', to_jsonb(respondent),
    'survey', to_jsonb(survey_record),
    'questions', coalesce((
      select jsonb_agg(to_jsonb(question) order by question.order_num)
      from public.survey_questions as question
      where question.survey_id = survey_record.id
    ), '[]'::jsonb)
  )
  from public.survey_respondents as respondent
  join public.survey as survey_record on survey_record.id = respondent.survey_id
  where respondent.token = p_token
  limit 1;
$$;


ALTER FUNCTION "public"."get_survey_assignment_bundle"("p_token" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."get_survey_assignment_bundle"("p_token" "uuid") IS 'Returns one invitation-token-scoped respondent, survey and questionnaire bundle without exposing other assignments.';



CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  requested_role text := coalesce(new.raw_user_meta_data->>'role', 'client');
  safe_role text;
begin
  safe_role := case
    when requested_role in ('client', 'employee') then requested_role
    else 'client'
  end;

  insert into public.profiles (
    id, email, full_name, role, job_title, username, position, active, created_at
  )
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    safe_role,
    coalesce(new.raw_user_meta_data->>'job_title', ''),
    nullif(trim(new.raw_user_meta_data->>'username'), ''),
    nullif(trim(new.raw_user_meta_data->>'position'), ''),
    true,
    now()
  )
  on conflict (id) do nothing;

  return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
      AND role IN ('consultant', 'admin', 'superadmin')
  );
$$;


ALTER FUNCTION "public"."is_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_superadmin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'superadmin'
  );
$$;


ALTER FUNCTION "public"."is_superadmin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_client_dimension_score_history"("p_organisation_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("assessment_type" "text", "survey_id" "uuid", "survey_title" "text", "assessment_date" timestamp with time zone, "dimension" "text", "score" integer, "response_count" bigint)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  caller_role text;
begin
  select profile.role
  into caller_role
  from public.profiles as profile
  where profile.id = auth.uid();

  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if p_organisation_id is not null
    and coalesce(caller_role, '') not in ('superadmin', 'super_admin') then
    raise exception 'Super-admin access is required for organisation preview.'
      using errcode = '42501';
  end if;

  return query
  with eligible_surveys as (
    select survey_record.*
    from public.survey as survey_record
    where survey_record.analytics_excluded is false
      and (
        (survey_record.assessment_type = 'culture'
          and survey_record.is_full_culture_assessment)
        or survey_record.assessment_type = '360'
      )
      and (
        survey_record.status = 'closed'
        or survey_record.live_end <= now()
      )
      and (
        (
          p_organisation_id is not null
          and caller_role in ('superadmin', 'super_admin')
          and survey_record.org_id = p_organisation_id
        )
        or (
          p_organisation_id is null
          and exists (
            select 1
            from public.survey_respondents as assignment
            where assignment.survey_id = survey_record.id
              and (
                assignment.user_id = auth.uid()
                or lower(assignment.email) = lower(auth.email())
              )
          )
        )
      )
  )
  select
    eligible.assessment_type,
    eligible.id as survey_id,
    eligible.title as survey_title,
    coalesce(eligible.live_end, eligible.live_start, eligible.created_at) as assessment_date,
    coalesce(nullif(btrim(question.dimension), ''), 'Uncategorised') as dimension,
    round(((avg(answer.value::numeric) - 1) / 4) * 100)::integer as score,
    count(distinct response.respondent_id)::bigint as response_count
  from eligible_surveys as eligible
  join public.survey_questions as question
    on question.survey_id = eligible.id
   and lower(question.question_type) = 'likert'
  join public.survey_responses as response
    on response.survey_id = eligible.id
  cross join lateral jsonb_each_text(response.answers) as answer(key, value)
  where answer.key = question.id::text
    and answer.value ~ '^[1-5](\.0+)?$'
  group by eligible.assessment_type, eligible.id, eligible.title,
    eligible.live_end, eligible.live_start, eligible.created_at,
    coalesce(nullif(btrim(question.dimension), ''), 'Uncategorised')
  order by coalesce(eligible.live_end, eligible.live_start, eligible.created_at) desc nulls last,
    coalesce(nullif(btrim(question.dimension), ''), 'Uncategorised');
end;
$_$;


ALTER FUNCTION "public"."list_client_dimension_score_history"("p_organisation_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."list_client_dimension_score_history"("p_organisation_id" "uuid") IS 'Returns assignment-scoped client or super-admin-preview aggregate dimension scores for closed Culture and 360 assessments.';



CREATE OR REPLACE FUNCTION "public"."list_client_open_theme_history"("p_organisation_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("assessment_type" "text", "survey_id" "uuid", "survey_title" "text", "assessment_date" timestamp with time zone, "theme" "text", "prompt_count" bigint, "response_count" bigint)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  caller_role text;
begin
  select profile.role
  into caller_role
  from public.profiles as profile
  where profile.id = auth.uid();

  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if p_organisation_id is not null
    and coalesce(caller_role, '') not in ('superadmin', 'super_admin') then
    raise exception 'Super-admin access is required for organisation preview.'
      using errcode = '42501';
  end if;

  return query
  with eligible_surveys as (
    select survey_record.*
    from public.survey as survey_record
    where survey_record.analytics_excluded is false
      and survey_record.assessment_type in ('culture', '360')
      and (
        survey_record.status = 'closed'
        or survey_record.live_end <= now()
      )
      and (
        (
          p_organisation_id is not null
          and caller_role in ('superadmin', 'super_admin')
          and survey_record.org_id = p_organisation_id
        )
        or (
          p_organisation_id is null
          and exists (
            select 1
            from public.survey_respondents as assignment
            where assignment.survey_id = survey_record.id
              and (
                assignment.user_id = auth.uid()
                or lower(assignment.email) = lower(auth.email())
              )
          )
        )
      )
  )
  select
    eligible.assessment_type,
    eligible.id as survey_id,
    eligible.title as survey_title,
    coalesce(eligible.live_end, eligible.live_start, eligible.created_at) as assessment_date,
    coalesce(nullif(btrim(question.dimension), ''), 'General feedback') as theme,
    count(distinct question.id)::bigint as prompt_count,
    count(distinct response.respondent_id)::bigint as response_count
  from eligible_surveys as eligible
  join public.survey_questions as question
    on question.survey_id = eligible.id
   and lower(question.question_type) in ('short_text', 'long_text', 'text')
  join public.survey_responses as response
    on response.survey_id = eligible.id
  cross join lateral jsonb_each_text(response.answers) as answer(key, value)
  where answer.key = question.id::text
    and btrim(answer.value) <> ''
  group by eligible.assessment_type, eligible.id, eligible.title,
    eligible.live_end, eligible.live_start, eligible.created_at,
    coalesce(nullif(btrim(question.dimension), ''), 'General feedback')
  order by coalesce(eligible.live_end, eligible.live_start, eligible.created_at) desc nulls last,
    coalesce(nullif(btrim(question.dimension), ''), 'General feedback');
end;
$$;


ALTER FUNCTION "public"."list_client_open_theme_history"("p_organisation_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."list_client_open_theme_history"("p_organisation_id" "uuid") IS 'Returns aggregate configured open-response theme coverage without comment text or respondent identities.';



CREATE OR REPLACE FUNCTION "public"."list_client_theme_summaries"("p_organisation_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("assessment_type" "text", "survey_id" "uuid", "survey_title" "text", "assessment_date" timestamp with time zone, "theme" "text", "summary" "text", "sort_order" integer)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  caller_role text;
begin
  select profile.role
  into caller_role
  from public.profiles as profile
  where profile.id = auth.uid();

  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if p_organisation_id is not null
    and coalesce(caller_role, '') not in ('superadmin', 'super_admin') then
    raise exception 'Super-admin access is required for organisation preview.'
      using errcode = '42501';
  end if;

  return query
  with eligible_surveys as (
    select survey_record.*
    from public.survey as survey_record
    where survey_record.analytics_excluded is false
      and (
        (survey_record.assessment_type = 'culture'
          and survey_record.is_full_culture_assessment)
        or survey_record.assessment_type = '360'
      )
      and (
        survey_record.status = 'closed'
        or survey_record.live_end <= now()
      )
      and (
        (
          p_organisation_id is not null
          and caller_role in ('superadmin', 'super_admin')
          and survey_record.org_id = p_organisation_id
        )
        or (
          p_organisation_id is null
          and exists (
            select 1
            from public.survey_respondents as assignment
            where assignment.survey_id = survey_record.id
              and (
                assignment.user_id = auth.uid()
                or lower(assignment.email) = lower(auth.email())
              )
          )
        )
      )
  )
  select
    eligible.assessment_type,
    eligible.id,
    eligible.title,
    coalesce(eligible.live_end, eligible.live_start, eligible.created_at),
    result_theme.theme,
    result_theme.summary,
    result_theme.sort_order
  from eligible_surveys as eligible
  join public.survey_result_themes as result_theme
    on result_theme.survey_id = eligible.id
   and result_theme.published
  order by coalesce(eligible.live_end, eligible.live_start, eligible.created_at) desc nulls last,
    result_theme.sort_order,
    result_theme.theme;
end;
$$;


ALTER FUNCTION "public"."list_client_theme_summaries"("p_organisation_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."list_client_theme_summaries"("p_organisation_id" "uuid") IS 'Returns published aggregate theme summaries for assigned client surveys or a super-admin preview organisation.';



CREATE OR REPLACE FUNCTION "public"."list_impersonation_audit"("p_limit" integer DEFAULT 100) RETURNS TABLE("id" "uuid", "impersonator_id" "uuid", "impersonator_name" "text", "impersonator_email" "text", "target_user_id" "uuid", "target_name" "text", "target_email" "text", "started_at" timestamp with time zone, "expires_at" timestamp with time zone, "ended_at" timestamp with time zone, "end_reason" "text", "user_agent" "text", "ip_address" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not exists (
    select 1
    from public.profiles
    where profiles.id = auth.uid()
      and profiles.role = 'superadmin'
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


ALTER FUNCTION "public"."list_impersonation_audit"("p_limit" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."list_impersonation_audit"("p_limit" integer) IS 'Returns the protected impersonation lifecycle ledger to active super admins.';



CREATE OR REPLACE FUNCTION "public"."list_my_auth_sessions"() RETURNS TABLE("id" "uuid", "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "user_agent" "text", "ip_address" "text", "is_current" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."list_my_auth_sessions"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."list_my_auth_sessions"() IS 'Lists only the signed-in user active Supabase Auth sessions.';



CREATE OR REPLACE FUNCTION "public"."list_my_culture_score_history"() RETURNS TABLE("survey_id" "uuid", "survey_title" "text", "assessment_date" timestamp with time zone, "score" integer, "response_count" bigint)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
  with eligible_surveys as (
    select survey_record.*
    from public.survey as survey_record
    where survey_record.analytics_excluded is false
      and survey_record.assessment_type = 'culture'
      and survey_record.is_full_culture_assessment
      and (
        survey_record.status = 'closed'
        or survey_record.live_end <= now()
      )
      and exists (
        select 1
        from public.survey_respondents as assignment
        where assignment.survey_id = survey_record.id
          and (
            assignment.user_id = auth.uid()
            or lower(assignment.email) = lower(auth.email())
          )
      )
  ), scored_surveys as (
    select
      eligible.id as survey_id,
      eligible.title as survey_title,
      coalesce(eligible.live_end, eligible.live_start, eligible.created_at) as assessment_date,
      round(((avg(answer.value::numeric) - 1) / 4) * 100)::integer as score,
      count(distinct response.respondent_id)::bigint as response_count
    from eligible_surveys as eligible
    join public.survey_questions as question
      on question.survey_id = eligible.id
     and lower(question.question_type) = 'likert'
    join public.survey_responses as response
      on response.survey_id = eligible.id
    cross join lateral jsonb_each_text(response.answers) as answer(key, value)
    where answer.key = question.id::text
      and answer.value ~ '^[1-5](\.0+)?$'
    group by eligible.id, eligible.title, eligible.live_end,
      eligible.live_start, eligible.created_at
  )
  select
    scored.survey_id,
    scored.survey_title,
    scored.assessment_date,
    scored.score,
    scored.response_count
  from scored_surveys as scored
  order by scored.assessment_date desc nulls last
  limit 2;
$_$;


ALTER FUNCTION "public"."list_my_culture_score_history"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."list_my_culture_score_history"() IS 'Returns at most two aggregate full-model culture scores for assessments assigned to the signed-in client. Pulse, 360, other and raw respondent data are excluded.';



CREATE OR REPLACE FUNCTION "public"."list_my_home_feed"() RETURNS TABLE("notification_key" "text", "kind" "text", "title" "text", "message" "text", "occurred_at" timestamp with time zone, "due_at" timestamp with time zone, "destination_type" "text", "destination_id" "uuid", "survey_id" "uuid", "question_id" "uuid", "organisation_id" "uuid", "is_read" boolean, "priority" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."list_my_home_feed"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_my_organisation_assessment_questions"("p_survey_id" "uuid") RETURNS TABLE("id" "uuid", "question_order" integer, "question_text" "text", "question_type" "text", "dimension" "text", "hint" "text", "options" "jsonb")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_organisation_id uuid := public.require_my_organisation_owner_scope();
begin
  if not exists (
    select 1
    from public.survey as survey_record
    where survey_record.id = p_survey_id
      and survey_record.org_id = v_organisation_id
      and survey_record.archived_at is null
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'CX004: This assessment is not available to your organisation.';
  end if;

  return query
  select
    question.id,
    question.order_num,
    question.text,
    question.question_type,
    question.dimension,
    question.hint,
    question.options
  from public.survey_questions as question
  where question.survey_id = p_survey_id
  order by question.order_num, question.id;
end;
$$;


ALTER FUNCTION "public"."list_my_organisation_assessment_questions"("p_survey_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_my_organisation_assessments"() RETURNS TABLE("id" "uuid", "title" "text", "assessment_type" "text", "status" "text", "live_start" timestamp with time zone, "live_end" timestamp with time zone, "assigned_count" bigint, "started_count" bigint, "completed_count" bigint, "completion_rate" numeric)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_organisation_id uuid := public.require_my_organisation_owner_scope();
begin
  return query
  select
    survey_record.id,
    survey_record.title,
    survey_record.assessment_type,
    survey_record.status,
    survey_record.live_start,
    survey_record.live_end,
    count(respondent.id)::bigint,
    count(respondent.id) filter (
      where respondent.started_at is not null
        or respondent.submitted_at is not null
    )::bigint,
    count(respondent.id) filter (
      where respondent.submitted_at is not null
    )::bigint,
    case
      when count(respondent.id) = 0 then 0::numeric
      else round(
        count(respondent.id) filter (
          where respondent.submitted_at is not null
        )::numeric * 100 / count(respondent.id)::numeric,
        1
      )
    end
  from public.survey as survey_record
  left join public.survey_respondents as respondent
    on respondent.survey_id = survey_record.id
  where survey_record.org_id = v_organisation_id
    and survey_record.archived_at is null
  group by survey_record.id
  order by survey_record.live_start desc nulls last, survey_record.created_at desc;
end;
$$;


ALTER FUNCTION "public"."list_my_organisation_assessments"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_my_organisation_dimension_scores"() RETURNS TABLE("assessment_type" "text", "survey_id" "uuid", "survey_title" "text", "assessment_date" timestamp with time zone, "dimension" "text", "score" integer, "response_count" bigint)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_organisation_id uuid := public.require_my_organisation_owner_scope();
begin
  return query
  with eligible_surveys as (
    select survey_record.*
    from public.survey as survey_record
    where survey_record.org_id = v_organisation_id
      and survey_record.archived_at is null
      and survey_record.analytics_excluded is not true
      and (
        survey_record.status = 'closed'
        or survey_record.live_end <= now()
      )
  ), scored_dimensions as (
    select
      eligible.assessment_type,
      eligible.id as survey_id,
      eligible.title as survey_title,
      coalesce(eligible.live_end, eligible.live_start, eligible.created_at) as assessment_date,
      coalesce(nullif(btrim(question.dimension), ''), 'Uncategorised') as dimension,
      round(((avg(answer.value::numeric) - 1) / 4) * 100)::integer as score,
      count(distinct response.respondent_id)::bigint as response_count
    from eligible_surveys as eligible
    join public.survey_questions as question
      on question.survey_id = eligible.id
     and lower(question.question_type) = 'likert'
    join public.survey_responses as response
      on response.survey_id = eligible.id
    cross join lateral jsonb_each_text(response.answers) as answer(key, value)
    where answer.key = question.id::text
      and answer.value ~ '^[1-5](\.0+)?$'
    group by
      eligible.assessment_type,
      eligible.id,
      eligible.title,
      eligible.live_end,
      eligible.live_start,
      eligible.created_at,
      coalesce(nullif(btrim(question.dimension), ''), 'Uncategorised')
  )
  select
    scored.assessment_type,
    scored.survey_id,
    scored.survey_title,
    scored.assessment_date,
    scored.dimension,
    scored.score,
    scored.response_count
  from scored_dimensions as scored
  where scored.response_count >= 5
  order by scored.assessment_date desc nulls last, scored.dimension;
end;
$_$;


ALTER FUNCTION "public"."list_my_organisation_dimension_scores"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_my_organisation_people"() RETURNS TABLE("id" "uuid", "full_name" "text", "email" "text", "active" boolean, "department" "text", "branch" "text", "location_site" "text", "job_title" "text", "position" "text", "manager_name" "text", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_organisation_id uuid := public.require_my_organisation_owner_scope();
begin
  return query
  select
    profile.id,
    profile.full_name,
    profile.email,
    coalesce(profile.active, true),
    profile.department,
    profile.branch,
    profile.location_site,
    profile.job_title,
    profile.position,
    manager.full_name,
    profile.created_at
  from public.profiles as profile
  left join public.profiles as manager on manager.id = profile.manager_id
  where profile.org_id = v_organisation_id
    and profile.role <> 'superadmin'
  order by profile.full_name nulls last, profile.email;
end;
$$;


ALTER FUNCTION "public"."list_my_organisation_people"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_my_profile_managers"() RETURNS TABLE("id" "uuid", "label" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select
    manager.id,
    coalesce(nullif(trim(manager.full_name), ''), manager.email, 'Manager')
      || ' — ' || manager.position as label
  from public.profiles as current_profile
  join public.profiles as manager
    on manager.org_id = current_profile.org_id
  where current_profile.id = auth.uid()
    and manager.id <> current_profile.id
    and manager.active is not false
    and manager.position in ('Manager', 'Senior Manager')
  order by label;
$$;


ALTER FUNCTION "public"."list_my_profile_managers"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_organisation_culture_score_history"("p_organisation_id" "uuid") RETURNS TABLE("survey_id" "uuid", "survey_title" "text", "assessment_date" timestamp with time zone, "score" integer, "response_count" bigint)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
begin
  if not exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.role in ('superadmin', 'super_admin')
  ) then
    raise exception 'Super-admin access is required for organisation preview.'
      using errcode = '42501';
  end if;

  return query
  with eligible_surveys as (
    select survey_record.*
    from public.survey as survey_record
    where survey_record.analytics_excluded is false
      and survey_record.org_id = p_organisation_id
      and survey_record.assessment_type = 'culture'
      and survey_record.is_full_culture_assessment
      and (
        survey_record.status = 'closed'
        or survey_record.live_end <= now()
      )
  ), scored_surveys as (
    select
      eligible.id as survey_id,
      eligible.title as survey_title,
      coalesce(eligible.live_end, eligible.live_start, eligible.created_at) as assessment_date,
      round(((avg(answer.value::numeric) - 1) / 4) * 100)::integer as score,
      count(distinct response.respondent_id)::bigint as response_count
    from eligible_surveys as eligible
    join public.survey_questions as question
      on question.survey_id = eligible.id
     and lower(question.question_type) = 'likert'
    join public.survey_responses as response
      on response.survey_id = eligible.id
    cross join lateral jsonb_each_text(response.answers) as answer(key, value)
    where answer.key = question.id::text
      and answer.value ~ '^[1-5](\.0+)?$'
    group by eligible.id, eligible.title, eligible.live_end,
      eligible.live_start, eligible.created_at
  )
  select
    scored.survey_id,
    scored.survey_title,
    scored.assessment_date,
    scored.score,
    scored.response_count
  from scored_surveys as scored
  order by scored.assessment_date desc nulls last
  limit 2;
end;
$_$;


ALTER FUNCTION "public"."list_organisation_culture_score_history"("p_organisation_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."list_organisation_culture_score_history"("p_organisation_id" "uuid") IS 'Returns aggregate culture history for the super-admin read-only organisation preview. No respondent identities or raw answers are exposed.';



CREATE OR REPLACE FUNCTION "public"."list_survey_engagement_funnel"("p_organisation_id" "uuid" DEFAULT NULL::"uuid", "p_survey_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("assigned_count" bigint, "email_sent_count" bigint, "delivered_count" bigint, "opened_count" bigint, "clicked_count" bigint, "accessed_count" bigint, "started_count" bigint, "completed_count" bigint, "abandoned_count" bigint, "repeat_access_count" bigint, "bounced_count" bigint, "spam_complaint_count" bigint)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not public.can_read_survey_engagement() then
    raise exception 'Staff access is required to view survey engagement analytics.'
      using errcode = '42501';
  end if;

  if p_survey_id is not null and not exists (
    select 1
    from public.survey as selected_survey
    where selected_survey.analytics_excluded is false
      and selected_survey.id = p_survey_id
      and (p_organisation_id is null or selected_survey.org_id = p_organisation_id)
  ) then
    raise exception 'The selected survey does not belong to the selected organisation.';
  end if;

  return query
  with eligible as (
    select respondent.id
    from public.survey_respondents as respondent
    join public.survey as survey_row on survey_row.id = respondent.survey_id
    where survey_row.analytics_excluded is false
      and (p_organisation_id is null or survey_row.org_id = p_organisation_id)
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


ALTER FUNCTION "public"."list_survey_engagement_funnel"("p_organisation_id" "uuid", "p_survey_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."list_survey_engagement_funnel"("p_organisation_id" "uuid", "p_survey_id" "uuid") IS 'Returns staff-only respondent funnel counts for an optional organisation and survey scope.';



CREATE OR REPLACE FUNCTION "public"."list_survey_review_comments"("p_survey_id" "uuid") RETURNS TABLE("id" "uuid", "survey_id" "uuid", "question_id" "uuid", "parent_comment_id" "uuid", "body" "text", "status" "text", "author_name" "text", "author_role" "text", "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "resolved_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."list_survey_review_comments"("p_survey_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_all_home_notifications_read"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."mark_all_home_notifications_read"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_home_notification_read"("p_notification_key" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."mark_home_notification_read"("p_notification_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."protect_temporary_access_fields"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if auth.uid() is not null and auth.role() is distinct from 'service_role' then
    if (new.must_change_password, new.temporary_password_issued_at,
        new.onboarding_completed_at, new.onboarding_email_message_id,
        new.onboarding_email_sent_at, new.onboarding_password_change_claimed_at)
       is distinct from
       (old.must_change_password, old.temporary_password_issued_at,
        old.onboarding_completed_at, old.onboarding_email_message_id,
        old.onboarding_email_sent_at, old.onboarding_password_change_claimed_at) then
      raise exception using errcode = '42501', message = 'Temporary access fields are managed by the server.';
    end if;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."protect_temporary_access_fields"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_survey_access"("p_token" "uuid", "p_access_id" "uuid") RETURNS TABLE("respondent_id" "uuid", "first_accessed_at" timestamp with time zone, "last_accessed_at" timestamp with time zone, "access_count" integer, "access_type" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_respondent public.survey_respondents%rowtype;
  v_accessed_at timestamptz := clock_timestamp();
  v_access_type text;
  v_inserted boolean := false;
  v_first_accessed_at timestamptz;
  v_last_accessed_at timestamptz;
  v_access_count integer;
begin
  if p_token is null then
    raise exception 'A survey access token is required.' using errcode = 'CX001';
  end if;

  if p_access_id is null then
    raise exception 'A survey access identifier is required.' using errcode = 'CX007';
  end if;

  select respondent.*
    into v_respondent
  from public.survey_respondents as respondent
  where respondent.token = p_token
  for update;

  if not found then
    raise exception 'This survey link is invalid.' using errcode = 'CX004';
  end if;

  v_access_type := case
    when v_respondent.access_count = 0 then 'first'
    else 'repeat'
  end;

  insert into public.survey_access_events (
    survey_id,
    respondent_id,
    access_id,
    accessed_at,
    access_type
  )
  values (
    v_respondent.survey_id,
    v_respondent.id,
    p_access_id,
    v_accessed_at,
    v_access_type
  )
  on conflict on constraint survey_access_events_respondent_access_key
    do nothing
  returning true into v_inserted;

  if v_inserted then
    update public.survey_respondents as respondent
    set
      access_count = respondent.access_count + 1,
      first_accessed_at = coalesce(respondent.first_accessed_at, v_accessed_at),
      last_accessed_at = v_accessed_at
    where respondent.id = v_respondent.id
    returning
      respondent.first_accessed_at,
      respondent.last_accessed_at,
      respondent.access_count
    into
      v_first_accessed_at,
      v_last_accessed_at,
      v_access_count;
  else
    select event.access_type
      into v_access_type
    from public.survey_access_events as event
    where event.respondent_id = v_respondent.id
      and event.access_id = p_access_id;

    select
      respondent.first_accessed_at,
      respondent.last_accessed_at,
      respondent.access_count
    into
      v_first_accessed_at,
      v_last_accessed_at,
      v_access_count
    from public.survey_respondents as respondent
    where respondent.id = v_respondent.id;
  end if;

  return query
  select
    v_respondent.id,
    v_first_accessed_at,
    v_last_accessed_at,
    v_access_count,
    v_access_type;
end;
$$;


ALTER FUNCTION "public"."record_survey_access"("p_token" "uuid", "p_access_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."record_survey_access"("p_token" "uuid", "p_access_id" "uuid") IS 'Records one idempotent survey page access without ambiguous output-column references.';



CREATE OR REPLACE FUNCTION "public"."record_survey_email_event"("p_event_key" "text", "p_postmark_message_id" "text", "p_event_type" "text", "p_occurred_at" timestamp with time zone, "p_details" "jsonb" DEFAULT '{}'::"jsonb") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."record_survey_email_event"("p_event_key" "text", "p_postmark_message_id" "text", "p_event_type" "text", "p_occurred_at" timestamp with time zone, "p_details" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_survey_email_message"("p_postmark_message_id" "text", "p_organisation_id" "uuid", "p_survey_id" "uuid", "p_respondent_id" "uuid", "p_email_type" "text", "p_tag" "text" DEFAULT NULL::"text", "p_message_stream" "text" DEFAULT NULL::"text", "p_accepted_at" timestamp with time zone DEFAULT "now"()) RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."record_survey_email_message"("p_postmark_message_id" "text", "p_organisation_id" "uuid", "p_survey_id" "uuid", "p_respondent_id" "uuid", "p_email_type" "text", "p_tag" "text", "p_message_stream" "text", "p_accepted_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."register_open_respondent"("p_open_token" "uuid", "p_department" "text", "p_job_title" "text", "p_tenure" "text", "p_job_grade" "text", "p_name" "text" DEFAULT NULL::"text") RETURNS TABLE("respondent_token" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_survey_id UUID;
  v_new_token UUID := gen_random_uuid();
BEGIN
  SELECT id INTO v_survey_id
  FROM public.survey
  WHERE open_link_token = p_open_token
    AND open_link_enabled = TRUE
    AND status = 'live';

  IF v_survey_id IS NULL THEN
    RAISE EXCEPTION 'Invalid or inactive open link';
  END IF;

  IF p_department IS NULL OR length(trim(p_department)) = 0 THEN
    RAISE EXCEPTION 'Department is required';
  END IF;
  IF p_job_title IS NULL OR length(trim(p_job_title)) = 0 THEN
    RAISE EXCEPTION 'Job title is required';
  END IF;
  IF p_tenure IS NULL OR length(trim(p_tenure)) = 0 THEN
    RAISE EXCEPTION 'Tenure is required';
  END IF;
  IF p_job_grade IS NULL OR length(trim(p_job_grade)) = 0 THEN
    RAISE EXCEPTION 'Job grade is required';
  END IF;

  INSERT INTO public.survey_respondents (survey_id, email, name, department, job_title, tenure, job_grade, token, source)
  VALUES (
    v_survey_id,
    'walkin-' || v_new_token || '@no-email.culturexe.internal',
    NULLIF(trim(p_name), ''),
    trim(p_department),
    trim(p_job_title),
    trim(p_tenure),
    trim(p_job_grade),
    v_new_token,
    'open_link'
  );

  RETURN QUERY SELECT v_new_token;
END;
$$;


ALTER FUNCTION "public"."register_open_respondent"("p_open_token" "uuid", "p_department" "text", "p_job_title" "text", "p_tenure" "text", "p_job_grade" "text", "p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reply_survey_review_comment"("p_parent_comment_id" "uuid", "p_body" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."reply_survey_review_comment"("p_parent_comment_id" "uuid", "p_body" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."require_my_organisation_owner_scope"() RETURNS "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_organisation_id uuid;
begin
  if auth.role() <> 'authenticated' or auth.uid() is null then
    raise exception using
      errcode = 'P0001',
      message = 'CX001: Authentication is required.';
  end if;

  select organisation.id
  into v_organisation_id
  from public.profiles as profile
  join public.organisations as organisation
    on organisation.id = profile.org_id
   and organisation.owner_profile_id = profile.id
  where profile.id = auth.uid()
    and profile.role = 'organisation_owner'
    and profile.active is not false;

  if v_organisation_id is null then
    raise exception using
      errcode = 'P0001',
      message = 'CX003: Active organisation-owner access is required.';
  end if;

  return v_organisation_id;
end;
$$;


ALTER FUNCTION "public"."require_my_organisation_owner_scope"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."revoke_my_auth_session"("p_session_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."revoke_my_auth_session"("p_session_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."revoke_my_auth_session"("p_session_id" "uuid") IS 'Revokes one Supabase Auth session only when it belongs to the signed-in user.';



CREATE OR REPLACE FUNCTION "public"."save_news_update"("p_id" "uuid", "p_title" "text", "p_summary" "text", "p_body" "text", "p_published" boolean, "p_organisation_ids" "uuid"[]) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  saved_id uuid;
  existing_published boolean := false;
  existing_published_at timestamptz;
begin
  if coalesce((
    select profile.role
    from public.profiles as profile
    where profile.id = auth.uid()
  ), '') not in ('consultant', 'admin', 'superadmin') then
    raise exception 'You do not have permission to manage news updates.' using errcode = '42501';
  end if;

  if coalesce(cardinality(p_organisation_ids), 0) = 0 then
    raise exception 'Select at least one organisation.' using errcode = '23514';
  end if;

  if p_id is not null then
    select published, published_at
    into existing_published, existing_published_at
    from public.news_updates
    where id = p_id;
  end if;

  insert into public.news_updates (
    id, title, summary, body, published, published_at, created_by
  ) values (
    coalesce(p_id, gen_random_uuid()),
    btrim(p_title),
    btrim(p_summary),
    btrim(p_body),
    p_published,
    case
      when p_published and existing_published then existing_published_at
      when p_published then now()
      else null
    end,
    auth.uid()
  )
  on conflict (id) do update set
    title = excluded.title,
    summary = excluded.summary,
    body = excluded.body,
    published = excluded.published,
    published_at = excluded.published_at,
    updated_at = now()
  returning id into saved_id;

  delete from public.news_update_organisations
  where news_update_id = saved_id;

  insert into public.news_update_organisations (
    news_update_id, organisation_id
  )
  select saved_id, organisation_id
  from unnest(p_organisation_ids) as organisation_id
  where organisation_id is not null
  group by organisation_id;

  return saved_id;
end;
$$;


ALTER FUNCTION "public"."save_news_update"("p_id" "uuid", "p_title" "text", "p_summary" "text", "p_body" "text", "p_published" boolean, "p_organisation_ids" "uuid"[]) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."save_news_update"("p_id" "uuid", "p_title" "text", "p_summary" "text", "p_body" "text", "p_published" boolean, "p_organisation_ids" "uuid"[]) IS 'Atomically saves a staff-managed news update and its organisation audiences.';



CREATE OR REPLACE FUNCTION "public"."save_survey_draft"("p_token" "uuid", "p_answers" "jsonb") RETURNS TABLE("respondent_id" "uuid", "started_at" timestamp with time zone, "draft_saved_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_respondent public.survey_respondents%rowtype;
  v_saved_at timestamptz := now();
begin
  if p_token is null then
    raise exception 'A survey access token is required.' using errcode = 'CX001';
  end if;

  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Draft answers must be a JSON object.' using errcode = 'CX002';
  end if;

  if octet_length(p_answers::text) > 1048576 then
    raise exception 'Draft answers exceed the 1 MB limit.' using errcode = 'CX003';
  end if;

  select sr.*
    into v_respondent
  from public.survey_respondents as sr
  where sr.token = p_token
  for update;

  if not found then
    raise exception 'This survey link is invalid.' using errcode = 'CX004';
  end if;

  if v_respondent.used or v_respondent.submitted_at is not null then
    raise exception 'This survey has already been submitted.' using errcode = 'CX005';
  end if;

  if not public.survey_accepting_responses(
    v_respondent.survey_id,
    v_respondent.id
  ) then
    raise exception 'This survey is closed and is no longer accepting responses.'
      using errcode = 'CX006';
  end if;

  update public.survey_respondents as sr
  set
    started_at = coalesce(sr.started_at, v_saved_at),
    draft_answers = p_answers,
    draft_saved_at = v_saved_at
  where sr.id = v_respondent.id
  returning sr.id, sr.started_at, sr.draft_saved_at
    into respondent_id, started_at, draft_saved_at;

  return next;
end;
$$;


ALTER FUNCTION "public"."save_survey_draft"("p_token" "uuid", "p_answers" "jsonb") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."save_survey_draft"("p_token" "uuid", "p_answers" "jsonb") IS 'Saves token-scoped partial survey answers while the survey response window is open. Drafts do not count as submitted responses.';



CREATE OR REPLACE FUNCTION "public"."save_survey_result_theme"("p_id" "uuid", "p_survey_id" "uuid", "p_theme" "text", "p_summary" "text", "p_published" boolean, "p_sort_order" integer DEFAULT 0) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  saved_id uuid;
begin
  if not public.can_manage_result_themes() then
    raise exception 'Staff access is required to manage result themes.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.survey as survey_record where survey_record.id = p_survey_id
  ) then
    raise exception 'The selected survey could not be found.' using errcode = '23503';
  end if;

  insert into public.survey_result_themes (
    id, survey_id, theme, summary, published, sort_order, created_by
  ) values (
    coalesce(p_id, gen_random_uuid()),
    p_survey_id,
    btrim(p_theme),
    btrim(p_summary),
    p_published,
    greatest(coalesce(p_sort_order, 0), 0),
    auth.uid()
  )
  on conflict (id) do update set
    theme = excluded.theme,
    summary = excluded.summary,
    published = excluded.published,
    sort_order = excluded.sort_order,
    updated_at = now()
  returning id into saved_id;

  return saved_id;
end;
$$;


ALTER FUNCTION "public"."save_survey_result_theme"("p_id" "uuid", "p_survey_id" "uuid", "p_theme" "text", "p_summary" "text", "p_published" boolean, "p_sort_order" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_organisations_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


ALTER FUNCTION "public"."set_organisations_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_survey_review_comment_resolved"("p_comment_id" "uuid", "p_resolved" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."set_survey_review_comment_resolved"("p_comment_id" "uuid", "p_resolved" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."start_survey_response"("p_token" "uuid") RETURNS TABLE("respondent_id" "uuid", "started_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_respondent public.survey_respondents%rowtype;
begin
  if p_token is null then
    raise exception 'A survey access token is required.'
      using errcode = 'CX001';
  end if;

  select sr.*
  into v_respondent
  from public.survey_respondents as sr
  where sr.token = p_token
  for update;

  if not found then
    raise exception 'This survey link is invalid.'
      using errcode = 'CX004';
  end if;

  if v_respondent.used
    or v_respondent.submitted_at is not null
  then
    raise exception 'This survey has already been submitted.'
      using errcode = 'CX005';
  end if;

  if not public.survey_accepting_responses(
    v_respondent.survey_id,
    v_respondent.id
  ) then
    raise exception
      'This survey is closed and is no longer accepting responses.'
      using errcode = 'CX006';
  end if;

  update public.survey_respondents as sr
  set started_at = coalesce(sr.started_at, now())
  where sr.id = v_respondent.id
  returning
    sr.id,
    sr.started_at
  into
    respondent_id,
    started_at;

  return next;
end;
$$;


ALTER FUNCTION "public"."start_survey_response"("p_token" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."start_survey_response"("p_token" "uuid") IS 'Records the first time a respondent opens an active survey without resetting resumed sessions.';



CREATE OR REPLACE FUNCTION "public"."submit_survey_response"("p_token" "uuid", "p_answers" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  respondent public.survey_respondents%rowtype;
  saved_response public.survey_responses%rowtype;
  survey_record public.survey%rowtype;
  submitted_time timestamptz := now();
begin
  select * into respondent
  from public.survey_respondents
  where token = p_token;

  if not found then
    raise exception 'This survey invitation is invalid.' using errcode = 'CX004';
  end if;

  if respondent.used or respondent.submitted_at is not null then
    raise exception 'This survey has already been submitted.' using errcode = 'CX005';
  end if;

  if not public.survey_accepting_responses(respondent.survey_id, respondent.id) then
    raise exception 'This survey is not currently accepting responses.' using errcode = 'CX006';
  end if;

  select * into survey_record
  from public.survey
  where id = respondent.survey_id;

  insert into public.survey_responses (
    survey_id, respondent_id, answers, submitted_at
  ) values (
    respondent.survey_id, respondent.id, coalesce(p_answers, '{}'::jsonb), submitted_time
  )
  returning * into saved_response;

  update public.survey_respondents
  set response_timing = case
    when survey_record.live_end is not null and submitted_time > survey_record.live_end then 'late'
    when survey_record.live_start is not null and survey_record.live_end is not null
      and submitted_time < survey_record.live_start + ((survey_record.live_end - survey_record.live_start) / 2)
      then 'early'
    else 'on_time'
  end
  where id = respondent.id;

  return to_jsonb(saved_response);
end;
$$;


ALTER FUNCTION "public"."submit_survey_response"("p_token" "uuid", "p_answers" "jsonb") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."submit_survey_response"("p_token" "uuid", "p_answers" "jsonb") IS 'Submits an assigned response, records timing and raises stable CultureXE error codes.';



CREATE OR REPLACE FUNCTION "public"."survey_accepting_responses"("p_survey_id" "uuid", "p_respondent_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select exists (
    select 1
    from public.survey as s
    join public.survey_respondents as sr
      on sr.survey_id = s.id
    where s.id = p_survey_id
      and sr.id = p_respondent_id
      and s.status = 'live'
      and s.live_start is not null
      and s.live_end is not null
      and s.live_end > s.live_start
      and now() >= s.live_start
      and now() < s.live_end
  );
$$;


ALTER FUNCTION "public"."survey_accepting_responses"("p_survey_id" "uuid", "p_respondent_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."survey_accepting_responses"("p_survey_id" "uuid", "p_respondent_id" "uuid") IS 'Returns true only when the respondent belongs to the survey and its live response window is currently open.';



CREATE OR REPLACE FUNCTION "public"."sync_organisation_control_values"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if length(btrim(coalesce(new.contact_department, ''))) >= 2 then
    insert into public.control_values (kind, value)
    values ('department', btrim(new.contact_department))
    on conflict (kind, normalised_value) do update set active = true;
  end if;
  if length(btrim(coalesce(new.contact_job_title, ''))) >= 2 then
    insert into public.control_values (kind, value)
    values ('job_title', btrim(new.contact_job_title))
    on conflict (kind, normalised_value) do update set active = true;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."sync_organisation_control_values"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_profile_control_values"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if length(btrim(coalesce(new.department, ''))) >= 2 then
    insert into public.control_values (kind, value)
    values ('department', btrim(new.department))
    on conflict (kind, normalised_value) do update set active = true;
  end if;
  if length(btrim(coalesce(new.job_title, ''))) >= 2 then
    insert into public.control_values (kind, value)
    values ('job_title', btrim(new.job_title))
    on conflict (kind, normalised_value) do update set active = true;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."sync_profile_control_values"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."temporary_access_state"("p_user_id" "uuid", "p_session_id" "uuid", "p_action" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_session_at timestamptz;
  v_profile public.profiles%rowtype;
  v_queue_status text;
  v_now timestamptz;
  v_expires_at timestamptz;
begin
  select created_at into v_session_at
  from auth.sessions
  where id = p_session_id and user_id = p_user_id;

  if v_session_at is null then
    return jsonb_build_object('state', 'sign_in_again');
  end if;

  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  if not found or v_profile.active is false then
    return jsonb_build_object('state', 'unavailable');
  end if;
  if not v_profile.must_change_password then
    return jsonb_build_object('state', 'complete');
  end if;

  if exists (
    select 1 from public.impersonation_sessions as impersonation
    where impersonation.target_user_id = p_user_id
      and impersonation.end_reason is distinct from 'start_failed'
      and v_session_at between impersonation.started_at
        and least(impersonation.ended_at, impersonation.expires_at)
  ) then
    return jsonb_build_object('state', 'unavailable');
  end if;

  v_now := clock_timestamp();
  if v_profile.onboarding_password_change_claimed_at > v_now - interval '2 minutes' then
    return jsonb_build_object('state', 'finishing');
  end if;

  select status into v_queue_status
  from public.onboarding_email_queue
  where user_id = p_user_id;

  if v_queue_status in ('pending', 'processing', 'paused') then
    return jsonb_build_object('state', 'queued');
  end if;

  if v_profile.temporary_password_issued_at > v_session_at then
    return jsonb_build_object('state', 'sign_in_again');
  end if;

  v_expires_at := v_profile.onboarding_email_sent_at + interval '720 hours';
  if v_expires_at is null or v_expires_at <= v_now then
    if p_action = 'resend' then
      insert into public.onboarding_email_queue as queue (user_id)
      values (p_user_id)
      on conflict (user_id) do update set
        status = 'pending',
        attempts = 0,
        next_attempt_at = v_now,
        claimed_at = null,
        last_error_code = null,
        last_error_message = null,
        postmark_message_id = null,
        sent_at = null,
        updated_at = v_now
      where queue.status in ('sent', 'failed');
      return jsonb_build_object('state', 'queued');
    end if;
    return jsonb_build_object('state', case when v_expires_at is null then 'email_needed' else 'expired' end);
  end if;

  if p_action = 'claim' then
    update public.profiles
    set onboarding_password_change_claimed_at = v_now
    where id = p_user_id;
    return jsonb_build_object('state', 'ready', 'claimedAt', v_now);
  end if;

  return jsonb_build_object('state', 'ready', 'expiresAt', v_expires_at);
end;
$$;


ALTER FUNCTION "public"."temporary_access_state"("p_user_id" "uuid", "p_session_id" "uuid", "p_action" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."touch_control_value"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  new.updated_at := now();
  return new;
end;
$$;


ALTER FUNCTION "public"."touch_control_value"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."touch_organisation_control_value"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin new.updated_at := now(); return new; end;
$$;


ALTER FUNCTION "public"."touch_organisation_control_value"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_organisation_owner_assignment"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_owner_organisation_id uuid;
  v_owner_role text;
  v_owner_active boolean;
begin
  if new.owner_profile_id is null then
    return new;
  end if;

  select profile.org_id, profile.role, profile.active
  into v_owner_organisation_id, v_owner_role, v_owner_active
  from public.profiles as profile
  where profile.id = new.owner_profile_id;

  if v_owner_organisation_id is distinct from new.id
    or v_owner_role is distinct from 'organisation_owner'
    or v_owner_active is false
  then
    raise exception using
      errcode = 'P0001',
      message = 'CX003: The selected organisation owner must be an active organisation-owner account in this organisation.';
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."validate_organisation_owner_assignment"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."bug_report_attachments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "report_id" "uuid" NOT NULL,
    "uploaded_by" "uuid" NOT NULL,
    "storage_path" "text" NOT NULL,
    "original_name" "text" NOT NULL,
    "content_type" "text" NOT NULL,
    "size_bytes" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "bug_report_attachments_content_type_check" CHECK (("char_length"("content_type") <= 160)),
    CONSTRAINT "bug_report_attachments_original_name_check" CHECK ((("char_length"("btrim"("original_name")) >= 1) AND ("char_length"("btrim"("original_name")) <= 255))),
    CONSTRAINT "bug_report_attachments_size_bytes_check" CHECK ((("size_bytes" > 0) AND ("size_bytes" <= 5242880)))
);


ALTER TABLE "public"."bug_report_attachments" OWNER TO "postgres";


COMMENT ON TABLE "public"."bug_report_attachments" IS 'Metadata for private files uploaded with bug reports.';



CREATE TABLE IF NOT EXISTS "public"."bug_report_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "report_id" "uuid" NOT NULL,
    "actor_id" "uuid",
    "event_type" "text" NOT NULL,
    "previous_status" "text",
    "new_status" "text",
    "note" "text",
    "details" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "email_message_id" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "bug_report_events_event_type_check" CHECK (("event_type" = ANY (ARRAY['reported'::"text", 'automatic_occurrence'::"text", 'status_changed'::"text", 'note_added'::"text", 'email_sent'::"text", 'email_failed'::"text", 'archived'::"text", 'restored'::"text"]))),
    CONSTRAINT "bug_report_events_new_status_check" CHECK ((("new_status" IS NULL) OR ("new_status" = ANY (ARRAY['reported'::"text", 'investigating'::"text", 'resolved'::"text", 'closed'::"text", 'duplicate'::"text"])))),
    CONSTRAINT "bug_report_events_note_check" CHECK ((("note" IS NULL) OR ("char_length"("note") <= 5000))),
    CONSTRAINT "bug_report_events_previous_status_check" CHECK ((("previous_status" IS NULL) OR ("previous_status" = ANY (ARRAY['reported'::"text", 'investigating'::"text", 'resolved'::"text", 'closed'::"text", 'duplicate'::"text"]))))
);


ALTER TABLE "public"."bug_report_events" OWNER TO "postgres";


COMMENT ON TABLE "public"."bug_report_events" IS 'Immutable audit history for bug report status, notes and email delivery events.';



CREATE TABLE IF NOT EXISTS "public"."bug_reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "report_number" bigint NOT NULL,
    "organisation_id" "uuid",
    "reporter_id" "uuid" NOT NULL,
    "reporter_name" "text" NOT NULL,
    "reporter_email" "text" NOT NULL,
    "reporter_role" "text",
    "category" "text" DEFAULT 'other'::"text" NOT NULL,
    "severity" "text" DEFAULT 'warning'::"text" NOT NULL,
    "status" "text" DEFAULT 'reported'::"text" NOT NULL,
    "source" "text" DEFAULT 'button'::"text" NOT NULL,
    "summary" "text" NOT NULL,
    "description" "text" NOT NULL,
    "extra_context" "text",
    "url" "text" NOT NULL,
    "route" "text" NOT NULL,
    "page_title" "text",
    "component" "text",
    "status_code" "text",
    "browser_name" "text",
    "browser_version" "text",
    "os_name" "text",
    "device_type" "text",
    "app_version" "text",
    "user_agent" "text",
    "viewport" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "target" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "diagnostic_context" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "fingerprint" "text" NOT NULL,
    "duplicate_of" "uuid",
    "support_note" "text",
    "support_email_message_id" "text",
    "receipt_email_message_id" "text",
    "receipt_email_sent_at" timestamp with time zone,
    "status_email_message_id" "text",
    "status_email_sent_at" timestamp with time zone,
    "status_changed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "status_changed_by" "uuid",
    "resolved_at" timestamp with time zone,
    "closed_at" timestamp with time zone,
    "occurred_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "occurrence_count" bigint DEFAULT 1 NOT NULL,
    "first_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "archived_at" timestamp with time zone,
    "archived_by" "uuid",
    CONSTRAINT "bug_reports_cannot_duplicate_itself" CHECK ((("duplicate_of" IS NULL) OR ("duplicate_of" <> "id"))),
    CONSTRAINT "bug_reports_category_check" CHECK (("category" = ANY (ARRAY['ui'::"text", 'functionality'::"text", 'data'::"text", 'performance'::"text", 'access'::"text", 'other'::"text"]))),
    CONSTRAINT "bug_reports_component_check" CHECK ((("component" IS NULL) OR ("char_length"("component") <= 200))),
    CONSTRAINT "bug_reports_description_check" CHECK ((("char_length"("btrim"("description")) >= 3) AND ("char_length"("btrim"("description")) <= 5000))),
    CONSTRAINT "bug_reports_device_type_check" CHECK ((("device_type" IS NULL) OR ("device_type" = ANY (ARRAY['desktop'::"text", 'tablet'::"text", 'mobile'::"text", 'unknown'::"text"])))),
    CONSTRAINT "bug_reports_duplicate_requires_target" CHECK ((("status" <> 'duplicate'::"text") OR ("duplicate_of" IS NOT NULL))),
    CONSTRAINT "bug_reports_extra_context_check" CHECK ((("extra_context" IS NULL) OR ("char_length"("extra_context") <= 5000))),
    CONSTRAINT "bug_reports_fingerprint_check" CHECK (("char_length"("fingerprint") <= 1000)),
    CONSTRAINT "bug_reports_occurrence_count_check" CHECK (("occurrence_count" > 0)),
    CONSTRAINT "bug_reports_page_title_check" CHECK ((("page_title" IS NULL) OR ("char_length"("page_title") <= 300))),
    CONSTRAINT "bug_reports_reporter_email_check" CHECK ((("char_length"("btrim"("reporter_email")) >= 3) AND ("char_length"("btrim"("reporter_email")) <= 254))),
    CONSTRAINT "bug_reports_reporter_name_check" CHECK ((("char_length"("btrim"("reporter_name")) >= 1) AND ("char_length"("btrim"("reporter_name")) <= 160))),
    CONSTRAINT "bug_reports_route_check" CHECK (("char_length"("route") <= 1000)),
    CONSTRAINT "bug_reports_severity_check" CHECK (("severity" = ANY (ARRAY['minor'::"text", 'warning'::"text", 'blocking'::"text"]))),
    CONSTRAINT "bug_reports_source_check" CHECK (("source" = ANY (ARRAY['button'::"text", 'context-menu'::"text", 'automatic-frontend'::"text", 'automatic-backend'::"text"]))),
    CONSTRAINT "bug_reports_status_check" CHECK (("status" = ANY (ARRAY['reported'::"text", 'investigating'::"text", 'resolved'::"text", 'closed'::"text", 'duplicate'::"text"]))),
    CONSTRAINT "bug_reports_status_code_check" CHECK ((("status_code" IS NULL) OR ("char_length"("status_code") <= 80))),
    CONSTRAINT "bug_reports_summary_check" CHECK ((("char_length"("btrim"("summary")) >= 3) AND ("char_length"("btrim"("summary")) <= 200))),
    CONSTRAINT "bug_reports_support_note_check" CHECK ((("support_note" IS NULL) OR ("char_length"("support_note") <= 5000))),
    CONSTRAINT "bug_reports_url_check" CHECK (("char_length"("url") <= 2000)),
    CONSTRAINT "bug_reports_user_agent_check" CHECK ((("user_agent" IS NULL) OR ("char_length"("user_agent") <= 1200)))
);


ALTER TABLE "public"."bug_reports" OWNER TO "postgres";


COMMENT ON TABLE "public"."bug_reports" IS 'Authenticated CultureXe issue reports with page diagnostics and support workflow status.';



COMMENT ON COLUMN "public"."bug_reports"."occurrence_count" IS 'Number of times the same automatically fingerprinted failure has been observed.';



COMMENT ON COLUMN "public"."bug_reports"."first_seen_at" IS 'First occurrence time for manual or automatically detected reports.';



COMMENT ON COLUMN "public"."bug_reports"."last_seen_at" IS 'Most recent occurrence time; updated when an automatic error repeats.';



COMMENT ON COLUMN "public"."bug_reports"."archived_at" IS 'When set, hides the issue from the current support queue without deleting its report or history.';



COMMENT ON COLUMN "public"."bug_reports"."archived_by" IS 'Staff profile that last archived the report; cleared when the report is restored.';



ALTER TABLE "public"."bug_reports" ALTER COLUMN "report_number" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."bug_reports_report_number_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."client_email_mfa_sessions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "auth_session_id" "uuid" NOT NULL,
    "code_hash" "text",
    "challenge_expires_at" timestamp with time zone,
    "verified_at" timestamp with time zone,
    "verification_expires_at" timestamp with time zone,
    "failed_attempts" smallint DEFAULT 0 NOT NULL,
    "last_sent_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "client_email_mfa_attempts_valid" CHECK ((("failed_attempts" >= 0) AND ("failed_attempts" <= 5))),
    CONSTRAINT "client_email_mfa_verification_window" CHECK (((("verified_at" IS NULL) AND ("verification_expires_at" IS NULL)) OR (("verified_at" IS NOT NULL) AND ("verification_expires_at" > "verified_at"))))
);


ALTER TABLE "public"."client_email_mfa_sessions" OWNER TO "postgres";


COMMENT ON TABLE "public"."client_email_mfa_sessions" IS 'Service-managed email second-factor challenges bound to one Supabase Auth session.';



CREATE TABLE IF NOT EXISTS "public"."control_values" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "kind" "text" NOT NULL,
    "value" "text" NOT NULL,
    "normalised_value" "text" GENERATED ALWAYS AS ("lower"("regexp_replace"("btrim"("value"), '\s+'::"text", ' '::"text", 'g'::"text"))) STORED,
    "active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid",
    CONSTRAINT "control_values_kind_check" CHECK (("kind" = ANY (ARRAY['department'::"text", 'job_title'::"text"]))),
    CONSTRAINT "control_values_value_check" CHECK ((("length"("btrim"("value")) >= 2) AND ("length"("btrim"("value")) <= 120)))
);


ALTER TABLE "public"."control_values" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."feature_request_attachments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "request_id" "uuid" NOT NULL,
    "uploaded_by" "uuid" NOT NULL,
    "storage_path" "text" NOT NULL,
    "original_name" "text" NOT NULL,
    "content_type" "text" NOT NULL,
    "size_bytes" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "feature_request_attachments_content_type_check" CHECK (("char_length"("content_type") <= 160)),
    CONSTRAINT "feature_request_attachments_original_name_check" CHECK ((("char_length"("btrim"("original_name")) >= 1) AND ("char_length"("btrim"("original_name")) <= 255))),
    CONSTRAINT "feature_request_attachments_size_bytes_check" CHECK ((("size_bytes" > 0) AND ("size_bytes" <= 5242880)))
);


ALTER TABLE "public"."feature_request_attachments" OWNER TO "postgres";


COMMENT ON TABLE "public"."feature_request_attachments" IS 'Metadata for private files uploaded with feature suggestions.';



CREATE TABLE IF NOT EXISTS "public"."feature_request_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "request_id" "uuid" NOT NULL,
    "actor_id" "uuid",
    "event_type" "text" NOT NULL,
    "previous_status" "text",
    "new_status" "text",
    "note" "text",
    "details" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "email_message_id" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "feature_request_events_event_type_check" CHECK (("event_type" = ANY (ARRAY['submitted'::"text", 'status_changed'::"text", 'note_added'::"text", 'email_sent'::"text", 'email_failed'::"text", 'archived'::"text", 'restored'::"text"]))),
    CONSTRAINT "feature_request_events_new_status_check" CHECK ((("new_status" IS NULL) OR ("new_status" = ANY (ARRAY['submitted'::"text", 'under_review'::"text", 'planned'::"text", 'declined'::"text", 'delivered'::"text", 'duplicate'::"text"])))),
    CONSTRAINT "feature_request_events_note_check" CHECK ((("note" IS NULL) OR ("char_length"("note") <= 5000))),
    CONSTRAINT "feature_request_events_previous_status_check" CHECK ((("previous_status" IS NULL) OR ("previous_status" = ANY (ARRAY['submitted'::"text", 'under_review'::"text", 'planned'::"text", 'declined'::"text", 'delivered'::"text", 'duplicate'::"text"]))))
);


ALTER TABLE "public"."feature_request_events" OWNER TO "postgres";


COMMENT ON TABLE "public"."feature_request_events" IS 'Immutable audit history for feature-request progress, notes and email delivery.';



CREATE TABLE IF NOT EXISTS "public"."feature_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "request_number" bigint NOT NULL,
    "organisation_id" "uuid",
    "requester_id" "uuid" NOT NULL,
    "requester_name" "text" NOT NULL,
    "requester_email" "text" NOT NULL,
    "requester_role" "text",
    "category" "text" DEFAULT 'other'::"text" NOT NULL,
    "priority" "text" DEFAULT 'important'::"text" NOT NULL,
    "status" "text" DEFAULT 'submitted'::"text" NOT NULL,
    "title" "text" NOT NULL,
    "problem" "text" NOT NULL,
    "desired_outcome" "text" NOT NULL,
    "benefit" "text",
    "extra_context" "text",
    "url" "text" NOT NULL,
    "route" "text" NOT NULL,
    "page_title" "text",
    "app_version" "text",
    "browser_name" "text",
    "browser_version" "text",
    "os_name" "text",
    "device_type" "text",
    "viewport" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "duplicate_of" "uuid",
    "support_note" "text",
    "support_email_message_id" "text",
    "receipt_email_message_id" "text",
    "receipt_email_sent_at" timestamp with time zone,
    "status_email_message_id" "text",
    "status_email_sent_at" timestamp with time zone,
    "status_changed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "status_changed_by" "uuid",
    "archived_at" timestamp with time zone,
    "archived_by" "uuid",
    "delivered_at" timestamp with time zone,
    "closed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "feature_requests_benefit_check" CHECK ((("benefit" IS NULL) OR ("char_length"("benefit") <= 5000))),
    CONSTRAINT "feature_requests_cannot_duplicate_itself" CHECK ((("duplicate_of" IS NULL) OR ("duplicate_of" <> "id"))),
    CONSTRAINT "feature_requests_category_check" CHECK (("category" = ANY (ARRAY['workflow'::"text", 'reporting'::"text", 'analytics'::"text", 'integration'::"text", 'accessibility'::"text", 'other'::"text"]))),
    CONSTRAINT "feature_requests_desired_outcome_check" CHECK ((("char_length"("btrim"("desired_outcome")) >= 3) AND ("char_length"("btrim"("desired_outcome")) <= 5000))),
    CONSTRAINT "feature_requests_device_type_check" CHECK ((("device_type" IS NULL) OR ("device_type" = ANY (ARRAY['desktop'::"text", 'tablet'::"text", 'mobile'::"text", 'unknown'::"text"])))),
    CONSTRAINT "feature_requests_duplicate_requires_target" CHECK ((("status" <> 'duplicate'::"text") OR ("duplicate_of" IS NOT NULL))),
    CONSTRAINT "feature_requests_extra_context_check" CHECK ((("extra_context" IS NULL) OR ("char_length"("extra_context") <= 5000))),
    CONSTRAINT "feature_requests_page_title_check" CHECK ((("page_title" IS NULL) OR ("char_length"("page_title") <= 300))),
    CONSTRAINT "feature_requests_priority_check" CHECK (("priority" = ANY (ARRAY['nice_to_have'::"text", 'important'::"text", 'high_value'::"text"]))),
    CONSTRAINT "feature_requests_problem_check" CHECK ((("char_length"("btrim"("problem")) >= 3) AND ("char_length"("btrim"("problem")) <= 5000))),
    CONSTRAINT "feature_requests_requester_email_check" CHECK ((("char_length"("btrim"("requester_email")) >= 3) AND ("char_length"("btrim"("requester_email")) <= 254))),
    CONSTRAINT "feature_requests_requester_name_check" CHECK ((("char_length"("btrim"("requester_name")) >= 1) AND ("char_length"("btrim"("requester_name")) <= 160))),
    CONSTRAINT "feature_requests_route_check" CHECK (("char_length"("route") <= 1000)),
    CONSTRAINT "feature_requests_status_check" CHECK (("status" = ANY (ARRAY['submitted'::"text", 'under_review'::"text", 'planned'::"text", 'declined'::"text", 'delivered'::"text", 'duplicate'::"text"]))),
    CONSTRAINT "feature_requests_support_note_check" CHECK ((("support_note" IS NULL) OR ("char_length"("support_note") <= 5000))),
    CONSTRAINT "feature_requests_title_check" CHECK ((("char_length"("btrim"("title")) >= 3) AND ("char_length"("btrim"("title")) <= 200))),
    CONSTRAINT "feature_requests_url_check" CHECK (("char_length"("url") <= 2000))
);


ALTER TABLE "public"."feature_requests" OWNER TO "postgres";


COMMENT ON TABLE "public"."feature_requests" IS 'User-submitted product suggestions managed separately from operational bug reports.';



ALTER TABLE "public"."feature_requests" ALTER COLUMN "request_number" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."feature_requests_request_number_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."home_notification_reads" (
    "profile_id" "uuid" NOT NULL,
    "notification_key" "text" NOT NULL,
    "read_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "home_notification_reads_notification_key_check" CHECK ((("char_length"("notification_key") >= 3) AND ("char_length"("notification_key") <= 500)))
);


ALTER TABLE "public"."home_notification_reads" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."impersonation_sessions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "impersonator_id" "uuid" NOT NULL,
    "target_user_id" "uuid" NOT NULL,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "ended_at" timestamp with time zone,
    "end_reason" "text",
    "user_agent" "text",
    "ip_address" "inet",
    CONSTRAINT "impersonation_session_distinct_users" CHECK (("impersonator_id" <> "target_user_id")),
    CONSTRAINT "impersonation_session_end_reason" CHECK ((("end_reason" IS NULL) OR ("end_reason" = ANY (ARRAY['returned'::"text", 'expired'::"text", 'origin_access_revoked'::"text", 'target_access_revoked'::"text", 'superseded'::"text", 'sign_out'::"text", 'start_failed'::"text"])))),
    CONSTRAINT "impersonation_session_valid_window" CHECK (("expires_at" > "started_at"))
);


ALTER TABLE "public"."impersonation_sessions" OWNER TO "postgres";


COMMENT ON TABLE "public"."impersonation_sessions" IS 'Service-role-only audit ledger for time-limited super-admin impersonation sessions.';



CREATE TABLE IF NOT EXISTS "public"."news_update_organisations" (
    "news_update_id" "uuid" NOT NULL,
    "organisation_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."news_update_organisations" OWNER TO "postgres";


COMMENT ON TABLE "public"."news_update_organisations" IS 'Organisation audiences for client-facing announcements.';



CREATE TABLE IF NOT EXISTS "public"."news_update_views" (
    "news_update_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "viewed_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."news_update_views" OWNER TO "postgres";


COMMENT ON TABLE "public"."news_update_views" IS 'Per-user announcement read receipts used for unread notification counts.';



CREATE TABLE IF NOT EXISTS "public"."news_updates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "summary" "text" NOT NULL,
    "body" "text" NOT NULL,
    "published" boolean DEFAULT false NOT NULL,
    "published_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "news_updates_body_check" CHECK ((("char_length"("btrim"("body")) >= 1) AND ("char_length"("btrim"("body")) <= 20000))),
    CONSTRAINT "news_updates_publication_date_check" CHECK (((NOT "published") OR ("published_at" IS NOT NULL))),
    CONSTRAINT "news_updates_summary_check" CHECK ((("char_length"("btrim"("summary")) >= 1) AND ("char_length"("btrim"("summary")) <= 500))),
    CONSTRAINT "news_updates_title_check" CHECK ((("char_length"("btrim"("title")) >= 1) AND ("char_length"("btrim"("title")) <= 160)))
);


ALTER TABLE "public"."news_updates" OWNER TO "postgres";


COMMENT ON TABLE "public"."news_updates" IS 'Client-facing announcements managed by AIA consultants and administrators.';



CREATE TABLE IF NOT EXISTS "public"."onboarding_email_queue" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "next_attempt_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "claimed_at" timestamp with time zone,
    "last_error_code" "text",
    "last_error_message" "text",
    "postmark_message_id" "text",
    "sent_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "onboarding_email_queue_attempts_check" CHECK (("attempts" >= 0)),
    CONSTRAINT "onboarding_email_queue_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'processing'::"text", 'paused'::"text", 'sent'::"text", 'failed'::"text"])))
);

ALTER TABLE ONLY "public"."onboarding_email_queue" FORCE ROW LEVEL SECURITY;


ALTER TABLE "public"."onboarding_email_queue" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."organisations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "industry" "text",
    "size" integer,
    "country" "text" DEFAULT 'South Africa'::"text",
    "contact_name" "text",
    "contact_email" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "employee_count" integer,
    "website" "text",
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "logo_path" "text",
    "banner_path" "text",
    "legal_name" "text",
    "registration_number" "text",
    "province" "text",
    "city" "text",
    "timezone" "text" DEFAULT 'Africa/Johannesburg'::"text" NOT NULL,
    "phone" "text",
    "email_domain" "text",
    "address_line_1" "text",
    "address_line_2" "text",
    "postal_code" "text",
    "trading_name" "text",
    "organisation_type" "text",
    "year_established" smallint,
    "country_of_registration" "text",
    "registered_address" "text",
    "general_email" "text",
    "main_phone" "text",
    "contact_first_name" "text",
    "contact_surname" "text",
    "contact_job_title" "text",
    "contact_phone" "text",
    "contact_department" "text",
    "preferred_locale" "text" DEFAULT 'en-ZA'::"text" NOT NULL,
    "external_reference" "text",
    "created_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_profile_id" "uuid",
    CONSTRAINT "organisations_email_domain_format_check" CHECK ((("email_domain" IS NULL) OR (("email_domain" = "lower"("email_domain")) AND ("email_domain" ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'::"text")))),
    CONSTRAINT "organisations_employee_count_check" CHECK ((("employee_count" IS NULL) OR ("employee_count" >= 0))),
    CONSTRAINT "organisations_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'inactive'::"text", 'onboarding'::"text"]))),
    CONSTRAINT "organisations_type_check" CHECK ((("organisation_type" IS NULL) OR ("organisation_type" = ANY (ARRAY['Private Company'::"text", 'Public Company'::"text", 'State-Owned Enterprise (SOE)'::"text", 'Government Department'::"text", 'Municipality / Local Government'::"text", 'Non-Profit Organisation (NPO)'::"text", 'Non-Governmental Organisation (NGO)'::"text", 'Trust'::"text", 'Partnership'::"text", 'Other'::"text"])))),
    CONSTRAINT "organisations_year_established_check" CHECK ((("year_established" IS NULL) OR (("year_established" >= 1700) AND ("year_established" <= 2100))))
);


ALTER TABLE "public"."organisations" OWNER TO "postgres";


COMMENT ON COLUMN "public"."organisations"."name" IS 'Registered or legal organisation name.';



COMMENT ON COLUMN "public"."organisations"."industry" IS 'Displayed as Sector on the frontend.';



COMMENT ON COLUMN "public"."organisations"."contact_name" IS 'Deprecated. Use contact_first_name and contact_surname for new functionality.';



COMMENT ON COLUMN "public"."organisations"."employee_count" IS 'Exact total employee headcount.';



COMMENT ON COLUMN "public"."organisations"."logo_path" IS 'Object path inside the Company Logos storage bucket.';



COMMENT ON COLUMN "public"."organisations"."banner_path" IS 'Object path inside the Company Banners storage bucket.';



COMMENT ON COLUMN "public"."organisations"."email_domain" IS 'Canonical lowercase domain required for organisation user CSV imports, without @ or protocol.';



CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "email" "text",
    "role" "text",
    "org_id" "uuid",
    "full_name" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "active" boolean DEFAULT true,
    "department" "text",
    "job_title" "text",
    "manager_id" "uuid",
    "hire_date" "date",
    "phone" "text",
    "username" "text",
    "position" "text",
    "branch" "text",
    "location_site" "text",
    "must_change_password" boolean DEFAULT false NOT NULL,
    "temporary_password_issued_at" timestamp with time zone,
    "onboarding_completed_at" timestamp with time zone,
    "onboarding_email_message_id" "text",
    "onboarding_email_sent_at" timestamp with time zone,
    "onboarding_password_change_claimed_at" timestamp with time zone,
    CONSTRAINT "profiles_position_check" CHECK (("position" = ANY (ARRAY['Executive'::"text", 'Senior Manager'::"text", 'Manager'::"text", 'Team Lead'::"text", 'Supervisor'::"text", 'Senior Employee'::"text", 'Employee'::"text", 'Intern'::"text", 'Contractor'::"text", 'Other'::"text"])))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


COMMENT ON COLUMN "public"."profiles"."branch" IS 'Employee branch, managed by authorised administrators and consultants.';



COMMENT ON COLUMN "public"."profiles"."location_site" IS 'Employee work location or site, managed by authorised administrators and consultants.';



COMMENT ON COLUMN "public"."profiles"."must_change_password" IS 'Forces accounts created with temporary credentials through first-login password setup.';



CREATE TABLE IF NOT EXISTS "public"."survey" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" DEFAULT 'DBN Culture Survey'::"text" NOT NULL,
    "description" "text",
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "live_start" timestamp with time zone,
    "live_end" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "open_link_enabled" boolean DEFAULT false NOT NULL,
    "open_link_token" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "org_id" "uuid" NOT NULL,
    "reminders_enabled" boolean DEFAULT false NOT NULL,
    "reminder_first_send_at" timestamp with time zone,
    "reminder_frequency_days" smallint DEFAULT 3 NOT NULL,
    "reminder_send_time" time without time zone DEFAULT '09:00:00'::time without time zone NOT NULL,
    "reminder_timezone" "text" DEFAULT 'Africa/Johannesburg'::"text" NOT NULL,
    "reminder_max_sends" smallint DEFAULT 3 NOT NULL,
    "email_invitations_enabled" boolean DEFAULT true NOT NULL,
    "email_reminders_enabled" boolean DEFAULT true NOT NULL,
    "email_receipts_enabled" boolean DEFAULT true NOT NULL,
    "sms_invitations_enabled" boolean DEFAULT false NOT NULL,
    "sms_reminders_enabled" boolean DEFAULT false NOT NULL,
    "sms_receipts_enabled" boolean DEFAULT false NOT NULL,
    "assessment_type" "text" DEFAULT 'culture'::"text" NOT NULL,
    "is_full_culture_assessment" boolean DEFAULT false NOT NULL,
    "archived_at" timestamp with time zone,
    "archived_by" "uuid",
    "analytics_excluded" boolean DEFAULT false NOT NULL,
    CONSTRAINT "survey_analytics_excluded_requires_archive" CHECK (((NOT "analytics_excluded") OR ("archived_at" IS NOT NULL))),
    CONSTRAINT "survey_assessment_type_check" CHECK (("assessment_type" = ANY (ARRAY['culture'::"text", 'pulse'::"text", '360'::"text", 'other'::"text"]))),
    CONSTRAINT "survey_full_culture_assessment_check" CHECK (((NOT "is_full_culture_assessment") OR ("assessment_type" = 'culture'::"text"))),
    CONSTRAINT "survey_reminder_frequency_days_check" CHECK ((("reminder_frequency_days" >= 1) AND ("reminder_frequency_days" <= 30))),
    CONSTRAINT "survey_reminder_max_sends_check" CHECK ((("reminder_max_sends" >= 1) AND ("reminder_max_sends" <= 20))),
    CONSTRAINT "survey_reminder_timezone_check" CHECK ((("length"("btrim"("reminder_timezone")) >= 1) AND ("length"("btrim"("reminder_timezone")) <= 100))),
    CONSTRAINT "survey_schedule_dates_check" CHECK ((("live_start" IS NULL) OR ("live_end" IS NULL) OR ("live_end" > "live_start")))
);


ALTER TABLE "public"."survey" OWNER TO "postgres";


COMMENT ON COLUMN "public"."survey"."reminders_enabled" IS 'Enables scheduled reminders. A scheduler must still invoke the reminder delivery endpoint.';



COMMENT ON COLUMN "public"."survey"."reminder_first_send_at" IS 'Earliest timestamp at which the automatic reminder schedule may begin.';



COMMENT ON COLUMN "public"."survey"."reminder_frequency_days" IS 'Number of days between automatic reminder runs.';



COMMENT ON COLUMN "public"."survey"."reminder_send_time" IS 'Preferred local delivery time for automatic reminders.';



COMMENT ON COLUMN "public"."survey"."reminder_timezone" IS 'IANA timezone used to interpret reminder_send_time.';



COMMENT ON COLUMN "public"."survey"."reminder_max_sends" IS 'Maximum number of reminders that may be sent to one respondent for this survey.';



COMMENT ON COLUMN "public"."survey"."assessment_type" IS 'Classifies the assessment so culture, pulse, 360 and other results remain distinct.';



COMMENT ON COLUMN "public"."survey"."is_full_culture_assessment" IS 'True only when the culture assessment covers the complete culture model and may contribute to the overall culture score.';



COMMENT ON COLUMN "public"."survey"."archived_at" IS 'When set, hides the survey from active management without deleting its data.';



COMMENT ON COLUMN "public"."survey"."analytics_excluded" IS 'When true, excludes this archived survey from analytics, dashboard totals and report exports.';



CREATE TABLE IF NOT EXISTS "public"."survey_access_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "survey_id" "uuid" NOT NULL,
    "respondent_id" "uuid" NOT NULL,
    "access_id" "uuid" NOT NULL,
    "accessed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "access_type" "text" NOT NULL,
    CONSTRAINT "survey_access_events_access_type_check" CHECK (("access_type" = ANY (ARRAY['first'::"text", 'repeat'::"text"])))
);


ALTER TABLE "public"."survey_access_events" OWNER TO "postgres";


COMMENT ON TABLE "public"."survey_access_events" IS 'Append-only ledger of idempotent survey page accesses used to distinguish first and repeat visits.';



CREATE TABLE IF NOT EXISTS "public"."survey_email_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "event_key" "text" NOT NULL,
    "postmark_message_id" "text" NOT NULL,
    "event_type" "text" NOT NULL,
    "occurred_at" timestamp with time zone NOT NULL,
    "received_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "details" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    CONSTRAINT "survey_email_events_details_object_check" CHECK (("jsonb_typeof"("details") = 'object'::"text")),
    CONSTRAINT "survey_email_events_type_check" CHECK (("event_type" = ANY (ARRAY['delivery'::"text", 'open'::"text", 'click'::"text", 'bounce'::"text", 'spam_complaint'::"text", 'subscription_change'::"text"])))
);


ALTER TABLE "public"."survey_email_events" OWNER TO "postgres";


COMMENT ON TABLE "public"."survey_email_events" IS 'Append-only, idempotent ledger of safe Postmark survey email engagement events.';



CREATE TABLE IF NOT EXISTS "public"."survey_email_messages" (
    "postmark_message_id" "text" NOT NULL,
    "organisation_id" "uuid" NOT NULL,
    "survey_id" "uuid" NOT NULL,
    "respondent_id" "uuid" NOT NULL,
    "email_type" "text" NOT NULL,
    "tag" "text",
    "message_stream" "text",
    "accepted_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "delivered_at" timestamp with time zone,
    "first_opened_at" timestamp with time zone,
    "first_clicked_at" timestamp with time zone,
    "bounced_at" timestamp with time zone,
    "spam_complaint_at" timestamp with time zone,
    "last_event_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "survey_email_messages_type_check" CHECK (("email_type" = ANY (ARRAY['invitation'::"text", 'reminder'::"text", 'receipt'::"text"])))
);


ALTER TABLE "public"."survey_email_messages" OWNER TO "postgres";


COMMENT ON TABLE "public"."survey_email_messages" IS 'Survey email send ledger keyed by the Postmark message ID and scoped to one respondent.';



CREATE TABLE IF NOT EXISTS "public"."survey_questions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "survey_id" "uuid" NOT NULL,
    "text" "text" NOT NULL,
    "hint" "text",
    "question_type" "text" DEFAULT 'likert'::"text" NOT NULL,
    "dimension" "text",
    "order_num" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "options" "jsonb"
);


ALTER TABLE "public"."survey_questions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."survey_respondents" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "survey_id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "name" "text",
    "department" "text",
    "job_title" "text",
    "token" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "used" boolean DEFAULT false NOT NULL,
    "invited_at" timestamp with time zone DEFAULT "now"(),
    "reminded_at" timestamp with time zone,
    "submitted_at" timestamp with time zone,
    "response_timing" "text",
    "user_id" "uuid",
    "draft_answers" "jsonb",
    "draft_saved_at" timestamp with time zone,
    "started_at" timestamp with time zone,
    "source" "text" DEFAULT 'invited'::"text" NOT NULL,
    "tenure" "text",
    "job_grade" "text",
    "reminder_count" smallint DEFAULT 0 NOT NULL,
    "last_reminder_attempted_at" timestamp with time zone,
    "last_reminder_error" "text",
    "completion_duration_seconds" integer,
    "first_accessed_at" timestamp with time zone,
    "last_accessed_at" timestamp with time zone,
    "access_count" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "survey_respondents_access_summary_valid" CHECK (((("access_count" = 0) AND ("first_accessed_at" IS NULL) AND ("last_accessed_at" IS NULL)) OR (("access_count" > 0) AND ("first_accessed_at" IS NOT NULL) AND ("last_accessed_at" IS NOT NULL) AND ("last_accessed_at" >= "first_accessed_at")))),
    CONSTRAINT "survey_respondents_completion_duration_nonnegative" CHECK ((("completion_duration_seconds" IS NULL) OR (("completion_duration_seconds" >= 0) AND ("started_at" IS NOT NULL) AND ("submitted_at" IS NOT NULL) AND ("submitted_at" >= "started_at")))),
    CONSTRAINT "survey_respondents_reminder_count_check" CHECK (("reminder_count" >= 0))
);


ALTER TABLE "public"."survey_respondents" OWNER TO "postgres";


COMMENT ON COLUMN "public"."survey_respondents"."reminder_count" IS 'Number of successfully delivered reminders for this respondent and survey.';



COMMENT ON COLUMN "public"."survey_respondents"."last_reminder_attempted_at" IS 'Timestamp of the latest reminder delivery attempt, whether successful or failed.';



COMMENT ON COLUMN "public"."survey_respondents"."last_reminder_error" IS 'Latest reminder delivery error. Cleared after a successful delivery.';



COMMENT ON COLUMN "public"."survey_respondents"."completion_duration_seconds" IS 'Elapsed whole seconds from the respondent first opening the survey to final submission.';



COMMENT ON COLUMN "public"."survey_respondents"."access_count" IS 'Total valid survey page loads recorded for this respondent after page-load deduplication.';



CREATE TABLE IF NOT EXISTS "public"."survey_responses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "survey_id" "uuid" NOT NULL,
    "respondent_id" "uuid" NOT NULL,
    "answers" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "submitted_at" timestamp with time zone DEFAULT "now"(),
    "receipt_email_attempted_at" timestamp with time zone,
    "receipt_email_sent_at" timestamp with time zone,
    "receipt_email_message_id" "text"
);


ALTER TABLE "public"."survey_responses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."survey_result_themes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "survey_id" "uuid" NOT NULL,
    "theme" "text" NOT NULL,
    "summary" "text" NOT NULL,
    "published" boolean DEFAULT false NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "survey_result_themes_sort_order_check" CHECK (("sort_order" >= 0)),
    CONSTRAINT "survey_result_themes_summary_check" CHECK ((("char_length"("btrim"("summary")) >= 1) AND ("char_length"("btrim"("summary")) <= 2000))),
    CONSTRAINT "survey_result_themes_theme_check" CHECK ((("char_length"("btrim"("theme")) >= 1) AND ("char_length"("btrim"("theme")) <= 160)))
);


ALTER TABLE "public"."survey_result_themes" OWNER TO "postgres";


COMMENT ON TABLE "public"."survey_result_themes" IS 'Staff-curated, publishable aggregate theme summaries for client historical results.';



CREATE TABLE IF NOT EXISTS "public"."survey_review_comments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "survey_id" "uuid" NOT NULL,
    "question_id" "uuid" NOT NULL,
    "author_profile_id" "uuid" NOT NULL,
    "body" "text" NOT NULL,
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "resolved_at" timestamp with time zone,
    "resolved_by" "uuid",
    "parent_comment_id" "uuid",
    CONSTRAINT "survey_review_comments_body_check" CHECK ((("char_length"("btrim"("body")) >= 1) AND ("char_length"("btrim"("body")) <= 4000))),
    CONSTRAINT "survey_review_comments_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'resolved'::"text"])))
);


ALTER TABLE "public"."survey_review_comments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."survey_template_questions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "template_id" "uuid" NOT NULL,
    "text" "text" NOT NULL,
    "hint" "text",
    "question_type" "text" DEFAULT 'LIKERT'::"text" NOT NULL,
    "dimension" "text",
    "order_num" integer DEFAULT 0 NOT NULL,
    "options" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "survey_template_questions_dimension_length" CHECK ((("dimension" IS NULL) OR ("length"("dimension") <= 180))),
    CONSTRAINT "survey_template_questions_hint_length" CHECK ((("hint" IS NULL) OR ("length"("hint") <= 2000))),
    CONSTRAINT "survey_template_questions_order_nonnegative" CHECK (("order_num" >= 0)),
    CONSTRAINT "survey_template_questions_text_not_blank" CHECK ((("length"("btrim"("text")) >= 1) AND ("length"("btrim"("text")) <= 5000)))
);


ALTER TABLE "public"."survey_template_questions" OWNER TO "postgres";


COMMENT ON TABLE "public"."survey_template_questions" IS 'Ordered reusable question content belonging to a survey template.';



CREATE TABLE IF NOT EXISTS "public"."survey_templates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "org_id" "uuid",
    "name" "text" NOT NULL,
    "description" "text",
    "active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "archived_at" timestamp with time zone,
    "archived_by" "uuid",
    CONSTRAINT "survey_templates_description_length" CHECK ((("description" IS NULL) OR ("length"("description") <= 5000))),
    CONSTRAINT "survey_templates_name_not_blank" CHECK ((("length"("btrim"("name")) >= 2) AND ("length"("btrim"("name")) <= 180)))
);


ALTER TABLE "public"."survey_templates" OWNER TO "postgres";


COMMENT ON TABLE "public"."survey_templates" IS 'Reusable global or organisation-specific survey definitions. Managed by super administrators.';



COMMENT ON COLUMN "public"."survey_templates"."org_id" IS 'Null for a global template; otherwise limits the template to one organisation.';



COMMENT ON COLUMN "public"."survey_templates"."archived_at" IS 'When set, hides the reusable template from active use without deleting it.';



ALTER TABLE ONLY "public"."bug_report_attachments"
    ADD CONSTRAINT "bug_report_attachments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bug_report_attachments"
    ADD CONSTRAINT "bug_report_attachments_storage_path_key" UNIQUE ("storage_path");



ALTER TABLE ONLY "public"."bug_report_events"
    ADD CONSTRAINT "bug_report_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bug_reports"
    ADD CONSTRAINT "bug_reports_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bug_reports"
    ADD CONSTRAINT "bug_reports_report_number_key" UNIQUE ("report_number");



ALTER TABLE ONLY "public"."client_email_mfa_sessions"
    ADD CONSTRAINT "client_email_mfa_sessions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."client_email_mfa_sessions"
    ADD CONSTRAINT "client_email_mfa_sessions_user_id_auth_session_id_key" UNIQUE ("user_id", "auth_session_id");



ALTER TABLE ONLY "public"."control_values"
    ADD CONSTRAINT "control_values_kind_normalised_value_key" UNIQUE ("kind", "normalised_value");



ALTER TABLE ONLY "public"."control_values"
    ADD CONSTRAINT "control_values_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feature_request_attachments"
    ADD CONSTRAINT "feature_request_attachments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feature_request_attachments"
    ADD CONSTRAINT "feature_request_attachments_storage_path_key" UNIQUE ("storage_path");



ALTER TABLE ONLY "public"."feature_request_events"
    ADD CONSTRAINT "feature_request_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feature_requests"
    ADD CONSTRAINT "feature_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feature_requests"
    ADD CONSTRAINT "feature_requests_request_number_key" UNIQUE ("request_number");



ALTER TABLE ONLY "public"."home_notification_reads"
    ADD CONSTRAINT "home_notification_reads_pkey" PRIMARY KEY ("profile_id", "notification_key");



ALTER TABLE ONLY "public"."impersonation_sessions"
    ADD CONSTRAINT "impersonation_sessions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."news_update_organisations"
    ADD CONSTRAINT "news_update_organisations_pkey" PRIMARY KEY ("news_update_id", "organisation_id");



ALTER TABLE ONLY "public"."news_update_views"
    ADD CONSTRAINT "news_update_views_pkey" PRIMARY KEY ("news_update_id", "user_id");



ALTER TABLE ONLY "public"."news_updates"
    ADD CONSTRAINT "news_updates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."onboarding_email_queue"
    ADD CONSTRAINT "onboarding_email_queue_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."onboarding_email_queue"
    ADD CONSTRAINT "onboarding_email_queue_user_id_key" UNIQUE ("user_id");



ALTER TABLE ONLY "public"."organisations"
    ADD CONSTRAINT "organisations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_username_key" UNIQUE ("username");



ALTER TABLE ONLY "public"."survey_access_events"
    ADD CONSTRAINT "survey_access_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."survey_access_events"
    ADD CONSTRAINT "survey_access_events_respondent_access_key" UNIQUE ("respondent_id", "access_id");



ALTER TABLE ONLY "public"."survey_email_events"
    ADD CONSTRAINT "survey_email_events_event_key_key" UNIQUE ("event_key");



ALTER TABLE ONLY "public"."survey_email_events"
    ADD CONSTRAINT "survey_email_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."survey_email_messages"
    ADD CONSTRAINT "survey_email_messages_pkey" PRIMARY KEY ("postmark_message_id");



ALTER TABLE ONLY "public"."survey"
    ADD CONSTRAINT "survey_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."survey_questions"
    ADD CONSTRAINT "survey_questions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."survey_respondents"
    ADD CONSTRAINT "survey_respondents_id_survey_key" UNIQUE ("id", "survey_id");



ALTER TABLE ONLY "public"."survey_respondents"
    ADD CONSTRAINT "survey_respondents_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."survey_respondents"
    ADD CONSTRAINT "survey_respondents_survey_id_email_key" UNIQUE ("survey_id", "email");



ALTER TABLE ONLY "public"."survey_responses"
    ADD CONSTRAINT "survey_responses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."survey_responses"
    ADD CONSTRAINT "survey_responses_respondent_id_key" UNIQUE ("respondent_id");



ALTER TABLE ONLY "public"."survey_result_themes"
    ADD CONSTRAINT "survey_result_themes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."survey_result_themes"
    ADD CONSTRAINT "survey_result_themes_survey_id_theme_key" UNIQUE ("survey_id", "theme");



ALTER TABLE ONLY "public"."survey_review_comments"
    ADD CONSTRAINT "survey_review_comments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."survey_template_questions"
    ADD CONSTRAINT "survey_template_questions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."survey_template_questions"
    ADD CONSTRAINT "survey_template_questions_template_order_unique" UNIQUE ("template_id", "order_num");



ALTER TABLE ONLY "public"."survey_templates"
    ADD CONSTRAINT "survey_templates_pkey" PRIMARY KEY ("id");



CREATE INDEX "bug_report_attachments_report_idx" ON "public"."bug_report_attachments" USING "btree" ("report_id", "created_at");



CREATE INDEX "bug_report_events_report_idx" ON "public"."bug_report_events" USING "btree" ("report_id", "created_at" DESC);



CREATE INDEX "bug_reports_archive_created_idx" ON "public"."bug_reports" USING "btree" ("archived_at", "created_at" DESC);



CREATE UNIQUE INDEX "bug_reports_automatic_fingerprint_key" ON "public"."bug_reports" USING "btree" ("source", "fingerprint") WHERE ("source" = ANY (ARRAY['automatic-frontend'::"text", 'automatic-backend'::"text"]));



CREATE INDEX "bug_reports_duplicate_idx" ON "public"."bug_reports" USING "btree" ("duplicate_of") WHERE ("duplicate_of" IS NOT NULL);



CREATE INDEX "bug_reports_last_seen_idx" ON "public"."bug_reports" USING "btree" ("last_seen_at" DESC) WHERE ("source" = ANY (ARRAY['automatic-frontend'::"text", 'automatic-backend'::"text"]));



CREATE INDEX "bug_reports_organisation_created_idx" ON "public"."bug_reports" USING "btree" ("organisation_id", "created_at" DESC);



CREATE INDEX "bug_reports_reporter_created_idx" ON "public"."bug_reports" USING "btree" ("reporter_id", "created_at" DESC);



CREATE INDEX "bug_reports_status_created_idx" ON "public"."bug_reports" USING "btree" ("status", "created_at" DESC);



CREATE INDEX "client_email_mfa_active_idx" ON "public"."client_email_mfa_sessions" USING "btree" ("user_id", "auth_session_id", "verification_expires_at");



CREATE INDEX "feature_request_attachments_request_idx" ON "public"."feature_request_attachments" USING "btree" ("request_id", "created_at");



CREATE INDEX "feature_request_events_request_idx" ON "public"."feature_request_events" USING "btree" ("request_id", "created_at" DESC);



CREATE INDEX "feature_requests_organisation_created_idx" ON "public"."feature_requests" USING "btree" ("organisation_id", "created_at" DESC);



CREATE INDEX "feature_requests_requester_created_idx" ON "public"."feature_requests" USING "btree" ("requester_id", "created_at" DESC);



CREATE INDEX "feature_requests_status_created_idx" ON "public"."feature_requests" USING "btree" ("status", "created_at" DESC);



CREATE INDEX "idx_profiles_org_id" ON "public"."profiles" USING "btree" ("org_id");



CREATE INDEX "idx_profiles_role" ON "public"."profiles" USING "btree" ("role");



CREATE INDEX "idx_survey_automatic_reminders" ON "public"."survey" USING "btree" ("reminder_first_send_at", "live_end") WHERE (("reminders_enabled" = true) AND ("status" = 'live'::"text"));



CREATE INDEX "impersonation_sessions_impersonator_idx" ON "public"."impersonation_sessions" USING "btree" ("impersonator_id", "started_at" DESC);



CREATE UNIQUE INDEX "impersonation_sessions_one_active_per_admin" ON "public"."impersonation_sessions" USING "btree" ("impersonator_id") WHERE ("ended_at" IS NULL);



CREATE INDEX "impersonation_sessions_target_idx" ON "public"."impersonation_sessions" USING "btree" ("target_user_id", "started_at" DESC);



CREATE INDEX "news_update_organisations_org_idx" ON "public"."news_update_organisations" USING "btree" ("organisation_id", "news_update_id");



CREATE INDEX "news_update_views_user_idx" ON "public"."news_update_views" USING "btree" ("user_id", "viewed_at" DESC);



CREATE INDEX "news_updates_published_at_idx" ON "public"."news_updates" USING "btree" ("published", "published_at" DESC);



CREATE INDEX "onboarding_email_queue_due_idx" ON "public"."onboarding_email_queue" USING "btree" ("status", "next_attempt_at", "created_at") WHERE ("sent_at" IS NULL);



CREATE INDEX "organisations_country_idx" ON "public"."organisations" USING "btree" ("country");



CREATE INDEX "organisations_industry_idx" ON "public"."organisations" USING "btree" ("industry");



CREATE INDEX "organisations_owner_profile_idx" ON "public"."organisations" USING "btree" ("owner_profile_id") WHERE ("owner_profile_id" IS NOT NULL);



CREATE UNIQUE INDEX "organisations_registration_number_idx" ON "public"."organisations" USING "btree" ("lower"("registration_number")) WHERE (("registration_number" IS NOT NULL) AND (TRIM(BOTH FROM "registration_number") <> ''::"text"));



CREATE INDEX "organisations_status_idx" ON "public"."organisations" USING "btree" ("status");



CREATE INDEX "organisations_type_idx" ON "public"."organisations" USING "btree" ("organisation_type");



CREATE UNIQUE INDEX "profiles_username_idx" ON "public"."profiles" USING "btree" ("lower"("username")) WHERE ("username" IS NOT NULL);



CREATE UNIQUE INDEX "survey_access_events_first_per_respondent_idx" ON "public"."survey_access_events" USING "btree" ("respondent_id") WHERE ("access_type" = 'first'::"text");



CREATE INDEX "survey_access_events_respondent_accessed_idx" ON "public"."survey_access_events" USING "btree" ("respondent_id", "accessed_at" DESC);



CREATE INDEX "survey_access_events_survey_accessed_idx" ON "public"."survey_access_events" USING "btree" ("survey_id", "accessed_at" DESC);



CREATE INDEX "survey_analytics_included_idx" ON "public"."survey" USING "btree" ("org_id", "created_at" DESC) WHERE ("analytics_excluded" IS FALSE);



CREATE INDEX "survey_archived_at_idx" ON "public"."survey" USING "btree" ("archived_at");



CREATE INDEX "survey_email_events_message_time_idx" ON "public"."survey_email_events" USING "btree" ("postmark_message_id", "occurred_at" DESC);



CREATE INDEX "survey_email_events_type_time_idx" ON "public"."survey_email_events" USING "btree" ("event_type", "occurred_at" DESC);



CREATE INDEX "survey_email_messages_respondent_idx" ON "public"."survey_email_messages" USING "btree" ("respondent_id", "accepted_at" DESC);



CREATE INDEX "survey_email_messages_scope_idx" ON "public"."survey_email_messages" USING "btree" ("organisation_id", "survey_id", "accepted_at" DESC);



CREATE INDEX "survey_org_id_idx" ON "public"."survey" USING "btree" ("org_id");



CREATE INDEX "survey_result_themes_survey_idx" ON "public"."survey_result_themes" USING "btree" ("survey_id", "published", "sort_order", "created_at");



CREATE INDEX "survey_review_comments_parent_idx" ON "public"."survey_review_comments" USING "btree" ("parent_comment_id", "created_at");



CREATE INDEX "survey_review_comments_question_idx" ON "public"."survey_review_comments" USING "btree" ("question_id", "created_at");



CREATE INDEX "survey_review_comments_survey_idx" ON "public"."survey_review_comments" USING "btree" ("survey_id", "created_at");



CREATE INDEX "survey_template_questions_template_id_idx" ON "public"."survey_template_questions" USING "btree" ("template_id", "order_num");



CREATE INDEX "survey_templates_active_idx" ON "public"."survey_templates" USING "btree" ("active");



CREATE INDEX "survey_templates_archived_at_idx" ON "public"."survey_templates" USING "btree" ("archived_at");



CREATE UNIQUE INDEX "survey_templates_global_name_unique" ON "public"."survey_templates" USING "btree" ("lower"("btrim"("name"))) WHERE ("org_id" IS NULL);



CREATE INDEX "survey_templates_org_id_idx" ON "public"."survey_templates" USING "btree" ("org_id");



CREATE UNIQUE INDEX "survey_templates_org_name_unique" ON "public"."survey_templates" USING "btree" ("org_id", "lower"("btrim"("name"))) WHERE ("org_id" IS NOT NULL);



CREATE OR REPLACE TRIGGER "control_values_touch" BEFORE UPDATE ON "public"."control_values" FOR EACH ROW EXECUTE FUNCTION "public"."touch_control_value"();



CREATE OR REPLACE TRIGGER "finalize_respondent_after_response" AFTER INSERT OR UPDATE OF "submitted_at" ON "public"."survey_responses" FOR EACH ROW EXECUTE FUNCTION "public"."finalize_respondent_on_response"();



CREATE OR REPLACE TRIGGER "organisations_set_updated_at" BEFORE UPDATE ON "public"."organisations" FOR EACH ROW EXECUTE FUNCTION "public"."set_organisations_updated_at"();



CREATE OR REPLACE TRIGGER "organisations_sync_control_values" AFTER INSERT OR UPDATE ON "public"."organisations" FOR EACH ROW EXECUTE FUNCTION "public"."sync_organisation_control_values"();



CREATE OR REPLACE TRIGGER "profiles_privilege_lock" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_profile_privilege_lock"();



CREATE OR REPLACE TRIGGER "profiles_sync_control_values" AFTER INSERT OR UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."sync_profile_control_values"();



CREATE OR REPLACE TRIGGER "protect_temporary_access_fields" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."protect_temporary_access_fields"();



CREATE OR REPLACE TRIGGER "survey_completion_receipt" AFTER INSERT ON "public"."survey_responses" FOR EACH ROW EXECUTE FUNCTION "supabase_functions"."http_request"('https://www.culture-xe.com/api/surveys/receipt', 'POST', '{"Content-type":"application/json","x-webhook-secret":"17dbefbf63722a2d3bac9817d1901d80c8d08a6399ec32941857dfbcf7c8cb5d+"}', '{}', '10000');



CREATE OR REPLACE TRIGGER "survey_template_questions_set_updated_at" BEFORE UPDATE ON "public"."survey_template_questions" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "survey_templates_set_updated_at" BEFORE UPDATE ON "public"."survey_templates" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "validate_organisation_owner_assignment" BEFORE INSERT OR UPDATE OF "id", "owner_profile_id" ON "public"."organisations" FOR EACH ROW EXECUTE FUNCTION "public"."validate_organisation_owner_assignment"();



ALTER TABLE ONLY "public"."bug_report_attachments"
    ADD CONSTRAINT "bug_report_attachments_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "public"."bug_reports"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bug_report_attachments"
    ADD CONSTRAINT "bug_report_attachments_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."bug_report_events"
    ADD CONSTRAINT "bug_report_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bug_report_events"
    ADD CONSTRAINT "bug_report_events_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "public"."bug_reports"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bug_reports"
    ADD CONSTRAINT "bug_reports_archived_by_fkey" FOREIGN KEY ("archived_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bug_reports"
    ADD CONSTRAINT "bug_reports_duplicate_of_fkey" FOREIGN KEY ("duplicate_of") REFERENCES "public"."bug_reports"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bug_reports"
    ADD CONSTRAINT "bug_reports_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bug_reports"
    ADD CONSTRAINT "bug_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."bug_reports"
    ADD CONSTRAINT "bug_reports_status_changed_by_fkey" FOREIGN KEY ("status_changed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."client_email_mfa_sessions"
    ADD CONSTRAINT "client_email_mfa_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."control_values"
    ADD CONSTRAINT "control_values_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."feature_request_attachments"
    ADD CONSTRAINT "feature_request_attachments_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "public"."feature_requests"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feature_request_attachments"
    ADD CONSTRAINT "feature_request_attachments_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."feature_request_events"
    ADD CONSTRAINT "feature_request_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."feature_request_events"
    ADD CONSTRAINT "feature_request_events_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "public"."feature_requests"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feature_requests"
    ADD CONSTRAINT "feature_requests_archived_by_fkey" FOREIGN KEY ("archived_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."feature_requests"
    ADD CONSTRAINT "feature_requests_duplicate_of_fkey" FOREIGN KEY ("duplicate_of") REFERENCES "public"."feature_requests"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."feature_requests"
    ADD CONSTRAINT "feature_requests_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."feature_requests"
    ADD CONSTRAINT "feature_requests_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."feature_requests"
    ADD CONSTRAINT "feature_requests_status_changed_by_fkey" FOREIGN KEY ("status_changed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."home_notification_reads"
    ADD CONSTRAINT "home_notification_reads_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."news_update_organisations"
    ADD CONSTRAINT "news_update_organisations_news_update_id_fkey" FOREIGN KEY ("news_update_id") REFERENCES "public"."news_updates"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."news_update_organisations"
    ADD CONSTRAINT "news_update_organisations_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."news_update_views"
    ADD CONSTRAINT "news_update_views_news_update_id_fkey" FOREIGN KEY ("news_update_id") REFERENCES "public"."news_updates"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."news_update_views"
    ADD CONSTRAINT "news_update_views_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."news_updates"
    ADD CONSTRAINT "news_updates_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."onboarding_email_queue"
    ADD CONSTRAINT "onboarding_email_queue_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."organisations"
    ADD CONSTRAINT "organisations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."organisations"
    ADD CONSTRAINT "organisations_owner_profile_id_fkey" FOREIGN KEY ("owner_profile_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."survey_access_events"
    ADD CONSTRAINT "survey_access_events_respondent_id_fkey" FOREIGN KEY ("respondent_id") REFERENCES "public"."survey_respondents"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_access_events"
    ADD CONSTRAINT "survey_access_events_respondent_survey_fkey" FOREIGN KEY ("respondent_id", "survey_id") REFERENCES "public"."survey_respondents"("id", "survey_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_access_events"
    ADD CONSTRAINT "survey_access_events_survey_id_fkey" FOREIGN KEY ("survey_id") REFERENCES "public"."survey"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey"
    ADD CONSTRAINT "survey_archived_by_fkey" FOREIGN KEY ("archived_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."survey_email_events"
    ADD CONSTRAINT "survey_email_events_postmark_message_id_fkey" FOREIGN KEY ("postmark_message_id") REFERENCES "public"."survey_email_messages"("postmark_message_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_email_messages"
    ADD CONSTRAINT "survey_email_messages_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_email_messages"
    ADD CONSTRAINT "survey_email_messages_respondent_survey_fkey" FOREIGN KEY ("respondent_id", "survey_id") REFERENCES "public"."survey_respondents"("id", "survey_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_email_messages"
    ADD CONSTRAINT "survey_email_messages_survey_id_fkey" FOREIGN KEY ("survey_id") REFERENCES "public"."survey"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey"
    ADD CONSTRAINT "survey_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."survey_questions"
    ADD CONSTRAINT "survey_questions_survey_id_fkey" FOREIGN KEY ("survey_id") REFERENCES "public"."survey"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_respondents"
    ADD CONSTRAINT "survey_respondents_survey_id_fkey" FOREIGN KEY ("survey_id") REFERENCES "public"."survey"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_respondents"
    ADD CONSTRAINT "survey_respondents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."survey_responses"
    ADD CONSTRAINT "survey_responses_respondent_id_fkey" FOREIGN KEY ("respondent_id") REFERENCES "public"."survey_respondents"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_responses"
    ADD CONSTRAINT "survey_responses_survey_id_fkey" FOREIGN KEY ("survey_id") REFERENCES "public"."survey"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_result_themes"
    ADD CONSTRAINT "survey_result_themes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."survey_result_themes"
    ADD CONSTRAINT "survey_result_themes_survey_id_fkey" FOREIGN KEY ("survey_id") REFERENCES "public"."survey"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_review_comments"
    ADD CONSTRAINT "survey_review_comments_author_profile_id_fkey" FOREIGN KEY ("author_profile_id") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."survey_review_comments"
    ADD CONSTRAINT "survey_review_comments_parent_comment_id_fkey" FOREIGN KEY ("parent_comment_id") REFERENCES "public"."survey_review_comments"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_review_comments"
    ADD CONSTRAINT "survey_review_comments_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "public"."survey_questions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_review_comments"
    ADD CONSTRAINT "survey_review_comments_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."survey_review_comments"
    ADD CONSTRAINT "survey_review_comments_survey_id_fkey" FOREIGN KEY ("survey_id") REFERENCES "public"."survey"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_template_questions"
    ADD CONSTRAINT "survey_template_questions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "public"."survey_templates"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."survey_templates"
    ADD CONSTRAINT "survey_templates_archived_by_fkey" FOREIGN KEY ("archived_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."survey_templates"
    ADD CONSTRAINT "survey_templates_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."survey_templates"
    ADD CONSTRAINT "survey_templates_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE CASCADE;



ALTER TABLE "public"."bug_report_attachments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bug_report_attachments_read_own_or_staff" ON "public"."bug_report_attachments" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."bug_reports" "report"
  WHERE (("report"."id" = "bug_report_attachments"."report_id") AND (("report"."reporter_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
           FROM "public"."profiles" "profile"
          WHERE (("profile"."id" = "auth"."uid"()) AND ("profile"."active" IS DISTINCT FROM false) AND ("profile"."role" = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text", 'super_admin'::"text"]))))))))));



ALTER TABLE "public"."bug_report_events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bug_report_events_read_own_or_staff" ON "public"."bug_report_events" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."bug_reports" "report"
  WHERE (("report"."id" = "bug_report_events"."report_id") AND (("report"."reporter_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
           FROM "public"."profiles" "profile"
          WHERE (("profile"."id" = "auth"."uid"()) AND ("profile"."active" IS DISTINCT FROM false) AND ("profile"."role" = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text", 'super_admin'::"text"]))))))))));



ALTER TABLE "public"."bug_reports" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bug_reports_read_own_or_staff" ON "public"."bug_reports" FOR SELECT TO "authenticated" USING ((("reporter_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
   FROM "public"."profiles" "profile"
  WHERE (("profile"."id" = "auth"."uid"()) AND ("profile"."active" IS DISTINCT FROM false) AND ("profile"."role" = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text", 'super_admin'::"text"])))))));



ALTER TABLE "public"."client_email_mfa_sessions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."control_values" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."feature_request_attachments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "feature_request_attachments_read_own_or_staff" ON "public"."feature_request_attachments" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."feature_requests" "request"
  WHERE (("request"."id" = "feature_request_attachments"."request_id") AND (("request"."requester_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
           FROM "public"."profiles" "profile"
          WHERE (("profile"."id" = "auth"."uid"()) AND ("profile"."active" IS DISTINCT FROM false) AND ("profile"."role" = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text", 'super_admin'::"text"]))))))))));



ALTER TABLE "public"."feature_request_events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "feature_request_events_read_own_or_staff" ON "public"."feature_request_events" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."feature_requests" "request"
  WHERE (("request"."id" = "feature_request_events"."request_id") AND (("request"."requester_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
           FROM "public"."profiles" "profile"
          WHERE (("profile"."id" = "auth"."uid"()) AND ("profile"."active" IS DISTINCT FROM false) AND ("profile"."role" = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text", 'super_admin'::"text"]))))))))));



ALTER TABLE "public"."feature_requests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "feature_requests_read_own_or_staff" ON "public"."feature_requests" FOR SELECT TO "authenticated" USING ((("requester_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
   FROM "public"."profiles" "profile"
  WHERE (("profile"."id" = "auth"."uid"()) AND ("profile"."active" IS DISTINCT FROM false) AND ("profile"."role" = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text", 'super_admin'::"text"])))))));



ALTER TABLE "public"."home_notification_reads" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."impersonation_sessions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."news_update_organisations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "news_update_organisations_client_read" ON "public"."news_update_organisations" FOR SELECT TO "authenticated" USING ("public"."can_read_news_update"("news_update_id"));



CREATE POLICY "news_update_organisations_staff_all" ON "public"."news_update_organisations" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text"])));



ALTER TABLE "public"."news_update_views" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "news_update_views_own_insert" ON "public"."news_update_views" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = "auth"."uid"()) AND "public"."can_read_news_update"("news_update_id")));



CREATE POLICY "news_update_views_own_read" ON "public"."news_update_views" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "news_update_views_own_update" ON "public"."news_update_views" FOR UPDATE TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "news_update_views_staff_read" ON "public"."news_update_views" FOR SELECT TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text"])));



ALTER TABLE "public"."news_updates" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "news_updates_client_read" ON "public"."news_updates" FOR SELECT TO "authenticated" USING ("public"."can_read_news_update"("id"));



CREATE POLICY "news_updates_staff_all" ON "public"."news_updates" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text"])));



ALTER TABLE "public"."onboarding_email_queue" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."organisations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "organisations_owner_read_own" ON "public"."organisations" FOR SELECT TO "authenticated" USING ((("owner_profile_id" = "auth"."uid"()) AND ("id" = "public"."get_my_org"()) AND ("public"."get_my_role"() = 'organisation_owner'::"text")));



CREATE POLICY "orgs_admin_all" ON "public"."organisations" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text"])));



CREATE POLICY "orgs_client_view" ON "public"."organisations" FOR SELECT TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['client'::"text", 'employee'::"text"])) AND ("id" = "public"."get_my_org"())));



ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles_delete_superadmin" ON "public"."profiles" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = 'superadmin'::"text"));



CREATE POLICY "profiles_insert_own" ON "public"."profiles" FOR INSERT TO "authenticated" WITH CHECK (("id" = "auth"."uid"()));



CREATE POLICY "profiles_select" ON "public"."profiles" FOR SELECT TO "authenticated" USING ((("id" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['consultant'::"text", 'admin'::"text", 'superadmin'::"text"]))));



CREATE POLICY "profiles_update_own" ON "public"."profiles" FOR UPDATE TO "authenticated" USING (("id" = "auth"."uid"())) WITH CHECK (("id" = "auth"."uid"()));



CREATE POLICY "sq_admin_write" ON "public"."survey_questions" TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



CREATE POLICY "sq_assigned_read" ON "public"."survey_questions" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."survey_respondents" "assignment"
  WHERE (("assignment"."survey_id" = "survey_questions"."survey_id") AND (("assignment"."user_id" = "auth"."uid"()) OR ("lower"("assignment"."email") = "lower"("auth"."email"())))))));



CREATE POLICY "sq_staff_read" ON "public"."survey_questions" FOR SELECT TO "authenticated" USING ("public"."is_admin"());



CREATE POLICY "sr_admin_all" ON "public"."survey_respondents" TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



CREATE POLICY "sr_own_select" ON "public"."survey_respondents" FOR SELECT TO "authenticated" USING ((("user_id" = "auth"."uid"()) OR ("lower"("email") = "lower"("auth"."email"()))));



CREATE POLICY "sr_own_update" ON "public"."survey_respondents" FOR UPDATE TO "authenticated" USING ((("user_id" = "auth"."uid"()) OR ("lower"("email") = "lower"("auth"."email"()))));



CREATE POLICY "sresp_admin_all" ON "public"."survey_responses" TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



CREATE POLICY "sresp_own_read" ON "public"."survey_responses" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."survey_respondents" "sr"
  WHERE (("sr"."id" = "survey_responses"."respondent_id") AND (("sr"."user_id" = "auth"."uid"()) OR ("lower"("sr"."email") = "lower"("auth"."email"())))))));



CREATE POLICY "sresp_own_write" ON "public"."survey_responses" FOR INSERT TO "authenticated" WITH CHECK (("public"."survey_accepting_responses"("survey_id", "respondent_id") AND (EXISTS ( SELECT 1
   FROM "public"."survey_respondents" "sr"
  WHERE (("sr"."id" = "survey_responses"."respondent_id") AND ("sr"."survey_id" = "survey_responses"."survey_id") AND (("sr"."user_id" = "auth"."uid"()) OR ("lower"("sr"."email") = "lower"("auth"."email"()))))))));



CREATE POLICY "staff_delete_respondents" ON "public"."survey_respondents" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['consultant'::"text", 'superadmin'::"text"])));



CREATE POLICY "staff_delete_responses" ON "public"."survey_responses" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['consultant'::"text", 'superadmin'::"text"])));



ALTER TABLE "public"."survey" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."survey_access_events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "survey_access_events_staff_read" ON "public"."survey_access_events" FOR SELECT TO "authenticated" USING ("public"."is_admin"());



CREATE POLICY "survey_admin_write" ON "public"."survey" TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



CREATE POLICY "survey_assigned_read" ON "public"."survey" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."survey_respondents" "assignment"
  WHERE (("assignment"."survey_id" = "survey"."id") AND (("assignment"."user_id" = "auth"."uid"()) OR ("lower"("assignment"."email") = "lower"("auth"."email"())))))));



ALTER TABLE "public"."survey_email_events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "survey_email_events_staff_read" ON "public"."survey_email_events" FOR SELECT TO "authenticated" USING ("public"."can_read_survey_engagement"());



ALTER TABLE "public"."survey_email_messages" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "survey_email_messages_staff_read" ON "public"."survey_email_messages" FOR SELECT TO "authenticated" USING ("public"."can_read_survey_engagement"());



ALTER TABLE "public"."survey_questions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."survey_respondents" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."survey_responses" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."survey_result_themes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "survey_result_themes_staff_all" ON "public"."survey_result_themes" TO "authenticated" USING ("public"."can_manage_result_themes"()) WITH CHECK ("public"."can_manage_result_themes"());



ALTER TABLE "public"."survey_review_comments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "survey_staff_read" ON "public"."survey" FOR SELECT TO "authenticated" USING ("public"."is_admin"());



ALTER TABLE "public"."survey_template_questions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "survey_template_questions_superadmin_all" ON "public"."survey_template_questions" TO "authenticated" USING ("public"."is_superadmin"()) WITH CHECK ("public"."is_superadmin"());



ALTER TABLE "public"."survey_templates" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "survey_templates_superadmin_all" ON "public"."survey_templates" TO "authenticated" USING ("public"."is_superadmin"()) WITH CHECK ("public"."is_superadmin"());



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



REVOKE ALL ON FUNCTION "public"."add_survey_review_comment"("p_survey_id" "uuid", "p_question_id" "uuid", "p_body" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."add_survey_review_comment"("p_survey_id" "uuid", "p_question_id" "uuid", "p_body" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_survey_review_comment"("p_survey_id" "uuid", "p_question_id" "uuid", "p_body" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_manage_result_themes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_manage_result_themes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_manage_result_themes"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_read_news_update"("p_news_update_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_read_news_update"("p_news_update_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_read_news_update"("p_news_update_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_read_survey_engagement"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_read_survey_engagement"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_read_survey_engagement"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."claim_onboarding_email_jobs"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."claim_onboarding_email_jobs"("p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."client_email_mfa_verified"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."client_email_mfa_verified"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."client_email_mfa_verified"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."enforce_client_email_mfa"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enforce_client_email_mfa"() TO "service_role";
GRANT ALL ON FUNCTION "public"."enforce_client_email_mfa"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_client_email_mfa"() TO "authenticated";



GRANT ALL ON FUNCTION "public"."enforce_profile_privilege_lock"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_profile_privilege_lock"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_profile_privilege_lock"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."finalize_respondent_on_response"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."finalize_respondent_on_response"() TO "anon";
GRANT ALL ON FUNCTION "public"."finalize_respondent_on_response"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."finalize_respondent_on_response"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_email_by_username"("p_username" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_email_by_username"("p_username" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_email_by_username"("p_username" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_my_org"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_my_org"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_my_org"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_my_organisation_owner_dashboard"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_my_organisation_owner_dashboard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_my_organisation_owner_dashboard"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_my_role"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_my_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_my_role"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_open_survey_bundle"("p_open_token" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_open_survey_bundle"("p_open_token" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_open_survey_bundle"("p_open_token" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_open_survey_bundle"("p_open_token" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_survey_assignment_bundle"("p_token" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_survey_assignment_bundle"("p_token" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_survey_assignment_bundle"("p_token" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_survey_assignment_bundle"("p_token" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."is_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "service_role";



GRANT ALL ON FUNCTION "public"."is_superadmin"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_superadmin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_superadmin"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_client_dimension_score_history"("p_organisation_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_client_dimension_score_history"("p_organisation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_client_dimension_score_history"("p_organisation_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_client_open_theme_history"("p_organisation_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_client_open_theme_history"("p_organisation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_client_open_theme_history"("p_organisation_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_client_theme_summaries"("p_organisation_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_client_theme_summaries"("p_organisation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_client_theme_summaries"("p_organisation_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_impersonation_audit"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_impersonation_audit"("p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_impersonation_audit"("p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_my_auth_sessions"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_my_auth_sessions"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_my_auth_sessions"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_my_culture_score_history"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_my_culture_score_history"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_my_culture_score_history"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_my_home_feed"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_my_home_feed"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_my_home_feed"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_my_organisation_assessment_questions"("p_survey_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_my_organisation_assessment_questions"("p_survey_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_my_organisation_assessment_questions"("p_survey_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_my_organisation_assessments"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_my_organisation_assessments"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_my_organisation_assessments"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_my_organisation_dimension_scores"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_my_organisation_dimension_scores"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_my_organisation_dimension_scores"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_my_organisation_people"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_my_organisation_people"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_my_organisation_people"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_my_profile_managers"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_my_profile_managers"() TO "anon";
GRANT ALL ON FUNCTION "public"."list_my_profile_managers"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_my_profile_managers"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_organisation_culture_score_history"("p_organisation_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_organisation_culture_score_history"("p_organisation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_organisation_culture_score_history"("p_organisation_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_survey_engagement_funnel"("p_organisation_id" "uuid", "p_survey_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_survey_engagement_funnel"("p_organisation_id" "uuid", "p_survey_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_survey_engagement_funnel"("p_organisation_id" "uuid", "p_survey_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_survey_review_comments"("p_survey_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_survey_review_comments"("p_survey_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_survey_review_comments"("p_survey_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."mark_all_home_notifications_read"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mark_all_home_notifications_read"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_all_home_notifications_read"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."mark_home_notification_read"("p_notification_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mark_home_notification_read"("p_notification_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_home_notification_read"("p_notification_key" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."protect_temporary_access_fields"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."protect_temporary_access_fields"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_survey_access"("p_token" "uuid", "p_access_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_survey_access"("p_token" "uuid", "p_access_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."record_survey_access"("p_token" "uuid", "p_access_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_survey_access"("p_token" "uuid", "p_access_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_survey_email_event"("p_event_key" "text", "p_postmark_message_id" "text", "p_event_type" "text", "p_occurred_at" timestamp with time zone, "p_details" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_survey_email_event"("p_event_key" "text", "p_postmark_message_id" "text", "p_event_type" "text", "p_occurred_at" timestamp with time zone, "p_details" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_survey_email_message"("p_postmark_message_id" "text", "p_organisation_id" "uuid", "p_survey_id" "uuid", "p_respondent_id" "uuid", "p_email_type" "text", "p_tag" "text", "p_message_stream" "text", "p_accepted_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_survey_email_message"("p_postmark_message_id" "text", "p_organisation_id" "uuid", "p_survey_id" "uuid", "p_respondent_id" "uuid", "p_email_type" "text", "p_tag" "text", "p_message_stream" "text", "p_accepted_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."register_open_respondent"("p_open_token" "uuid", "p_department" "text", "p_job_title" "text", "p_tenure" "text", "p_job_grade" "text", "p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."register_open_respondent"("p_open_token" "uuid", "p_department" "text", "p_job_title" "text", "p_tenure" "text", "p_job_grade" "text", "p_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."register_open_respondent"("p_open_token" "uuid", "p_department" "text", "p_job_title" "text", "p_tenure" "text", "p_job_grade" "text", "p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."register_open_respondent"("p_open_token" "uuid", "p_department" "text", "p_job_title" "text", "p_tenure" "text", "p_job_grade" "text", "p_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."reply_survey_review_comment"("p_parent_comment_id" "uuid", "p_body" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reply_survey_review_comment"("p_parent_comment_id" "uuid", "p_body" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reply_survey_review_comment"("p_parent_comment_id" "uuid", "p_body" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."require_my_organisation_owner_scope"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."require_my_organisation_owner_scope"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."require_my_organisation_owner_scope"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."revoke_my_auth_session"("p_session_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."revoke_my_auth_session"("p_session_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."revoke_my_auth_session"("p_session_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_news_update"("p_id" "uuid", "p_title" "text", "p_summary" "text", "p_body" "text", "p_published" boolean, "p_organisation_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_news_update"("p_id" "uuid", "p_title" "text", "p_summary" "text", "p_body" "text", "p_published" boolean, "p_organisation_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_news_update"("p_id" "uuid", "p_title" "text", "p_summary" "text", "p_body" "text", "p_published" boolean, "p_organisation_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_survey_draft"("p_token" "uuid", "p_answers" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_survey_draft"("p_token" "uuid", "p_answers" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."save_survey_draft"("p_token" "uuid", "p_answers" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_survey_draft"("p_token" "uuid", "p_answers" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_survey_result_theme"("p_id" "uuid", "p_survey_id" "uuid", "p_theme" "text", "p_summary" "text", "p_published" boolean, "p_sort_order" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_survey_result_theme"("p_id" "uuid", "p_survey_id" "uuid", "p_theme" "text", "p_summary" "text", "p_published" boolean, "p_sort_order" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_survey_result_theme"("p_id" "uuid", "p_survey_id" "uuid", "p_theme" "text", "p_summary" "text", "p_published" boolean, "p_sort_order" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."set_organisations_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_organisations_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_organisations_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_survey_review_comment_resolved"("p_comment_id" "uuid", "p_resolved" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_survey_review_comment_resolved"("p_comment_id" "uuid", "p_resolved" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_survey_review_comment_resolved"("p_comment_id" "uuid", "p_resolved" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."start_survey_response"("p_token" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."start_survey_response"("p_token" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."start_survey_response"("p_token" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."start_survey_response"("p_token" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."submit_survey_response"("p_token" "uuid", "p_answers" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."submit_survey_response"("p_token" "uuid", "p_answers" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."submit_survey_response"("p_token" "uuid", "p_answers" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."submit_survey_response"("p_token" "uuid", "p_answers" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."survey_accepting_responses"("p_survey_id" "uuid", "p_respondent_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."survey_accepting_responses"("p_survey_id" "uuid", "p_respondent_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."survey_accepting_responses"("p_survey_id" "uuid", "p_respondent_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."survey_accepting_responses"("p_survey_id" "uuid", "p_respondent_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."sync_organisation_control_values"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_organisation_control_values"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."sync_profile_control_values"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_profile_control_values"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."temporary_access_state"("p_user_id" "uuid", "p_session_id" "uuid", "p_action" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."temporary_access_state"("p_user_id" "uuid", "p_session_id" "uuid", "p_action" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."touch_control_value"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."touch_control_value"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."touch_organisation_control_value"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."touch_organisation_control_value"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."validate_organisation_owner_assignment"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."validate_organisation_owner_assignment"() TO "service_role";



GRANT ALL ON TABLE "public"."bug_report_attachments" TO "authenticated";
GRANT ALL ON TABLE "public"."bug_report_attachments" TO "service_role";



GRANT ALL ON TABLE "public"."bug_report_events" TO "authenticated";
GRANT ALL ON TABLE "public"."bug_report_events" TO "service_role";



GRANT ALL ON TABLE "public"."bug_reports" TO "authenticated";
GRANT ALL ON TABLE "public"."bug_reports" TO "service_role";



GRANT ALL ON SEQUENCE "public"."bug_reports_report_number_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."bug_reports_report_number_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."bug_reports_report_number_seq" TO "service_role";



GRANT ALL ON TABLE "public"."client_email_mfa_sessions" TO "service_role";



GRANT ALL ON TABLE "public"."control_values" TO "service_role";



GRANT ALL ON TABLE "public"."feature_request_attachments" TO "authenticated";
GRANT ALL ON TABLE "public"."feature_request_attachments" TO "service_role";



GRANT ALL ON TABLE "public"."feature_request_events" TO "authenticated";
GRANT ALL ON TABLE "public"."feature_request_events" TO "service_role";



GRANT ALL ON TABLE "public"."feature_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."feature_requests" TO "service_role";



GRANT ALL ON SEQUENCE "public"."feature_requests_request_number_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."feature_requests_request_number_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."feature_requests_request_number_seq" TO "service_role";



GRANT ALL ON TABLE "public"."home_notification_reads" TO "service_role";



GRANT ALL ON TABLE "public"."impersonation_sessions" TO "service_role";



GRANT ALL ON TABLE "public"."news_update_organisations" TO "authenticated";
GRANT ALL ON TABLE "public"."news_update_organisations" TO "service_role";



GRANT ALL ON TABLE "public"."news_update_views" TO "authenticated";
GRANT ALL ON TABLE "public"."news_update_views" TO "service_role";



GRANT ALL ON TABLE "public"."news_updates" TO "authenticated";
GRANT ALL ON TABLE "public"."news_updates" TO "service_role";



GRANT ALL ON TABLE "public"."onboarding_email_queue" TO "service_role";



GRANT ALL ON TABLE "public"."organisations" TO "anon";
GRANT ALL ON TABLE "public"."organisations" TO "authenticated";
GRANT ALL ON TABLE "public"."organisations" TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT ALL ON TABLE "public"."survey" TO "anon";
GRANT ALL ON TABLE "public"."survey" TO "authenticated";
GRANT ALL ON TABLE "public"."survey" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."survey_access_events" TO "authenticated";
GRANT ALL ON TABLE "public"."survey_access_events" TO "service_role";



GRANT ALL ON TABLE "public"."survey_email_events" TO "service_role";
GRANT SELECT ON TABLE "public"."survey_email_events" TO "authenticated";



GRANT ALL ON TABLE "public"."survey_email_messages" TO "service_role";
GRANT SELECT ON TABLE "public"."survey_email_messages" TO "authenticated";



GRANT ALL ON TABLE "public"."survey_questions" TO "anon";
GRANT ALL ON TABLE "public"."survey_questions" TO "authenticated";
GRANT ALL ON TABLE "public"."survey_questions" TO "service_role";



GRANT ALL ON TABLE "public"."survey_respondents" TO "anon";
GRANT ALL ON TABLE "public"."survey_respondents" TO "authenticated";
GRANT ALL ON TABLE "public"."survey_respondents" TO "service_role";



GRANT ALL ON TABLE "public"."survey_responses" TO "anon";
GRANT ALL ON TABLE "public"."survey_responses" TO "authenticated";
GRANT ALL ON TABLE "public"."survey_responses" TO "service_role";



GRANT ALL ON TABLE "public"."survey_result_themes" TO "authenticated";
GRANT ALL ON TABLE "public"."survey_result_themes" TO "service_role";



GRANT ALL ON TABLE "public"."survey_review_comments" TO "service_role";



GRANT ALL ON TABLE "public"."survey_template_questions" TO "authenticated";
GRANT ALL ON TABLE "public"."survey_template_questions" TO "service_role";



GRANT ALL ON TABLE "public"."survey_templates" TO "authenticated";
GRANT ALL ON TABLE "public"."survey_templates" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";







