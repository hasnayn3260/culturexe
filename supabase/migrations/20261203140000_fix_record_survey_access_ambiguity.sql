-- Repair BUG-00018. The table-returning function exposes respondent_id as a
-- PL/pgSQL output variable, so column inference in ON CONFLICT
-- (respondent_id, access_id) is ambiguous. Target the existing named unique
-- constraint and keep the public contract and analytics behaviour unchanged.

create or replace function public.record_survey_access(
  p_token uuid,
  p_access_id uuid
)
returns table (
  respondent_id uuid,
  first_accessed_at timestamptz,
  last_accessed_at timestamptz,
  access_count integer,
  access_type text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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

revoke all on function public.record_survey_access(uuid, uuid) from public;
grant execute on function public.record_survey_access(uuid, uuid)
  to anon, authenticated, service_role;

comment on function public.record_survey_access(uuid, uuid) is
  'Records one idempotent survey page access without ambiguous output-column references.';
