-- Validator for 20261203140000_fix_record_survey_access_ambiguity.sql
-- Every returned row must report PASS with issue_count = 0.

with function_definition as (
  select pg_get_functiondef(
    to_regprocedure('public.record_survey_access(uuid,uuid)')
  ) as definition
), checks as (
  select
    'Survey access ambiguity is removed'::text as check_name,
    case when definition ilike '%on conflict on constraint survey_access_events_respondent_access_key%'
      and definition not ilike '%on conflict (respondent_id, access_id)%'
      then 0 else 1 end::bigint as issue_count,
    'Expected the idempotent insert to target the named unique constraint.'::text as expectation
  from function_definition

  union all

  select
    'Survey access function remains secured',
    case when exists (
      select 1
      from pg_proc
      where oid = to_regprocedure('public.record_survey_access(uuid,uuid)')
        and prosecdef
        and provolatile = 'v'
        and proconfig @> array['search_path=public, pg_temp']
    ) then 0 else 1 end,
    'Expected the function to remain VOLATILE, SECURITY DEFINER and restricted to its fixed search path.'

  union all

  select
    'Survey access error mapping is preserved',
    count(*),
    'Expected CX001, CX004 and CX007 to remain available to frontend error mapping.'
  from (values ('CX001'), ('CX004'), ('CX007')) as required_codes(code)
  cross join function_definition
  where position(required_codes.code in function_definition.definition) = 0

  union all

  select
    'Survey access execution roles are preserved',
    (
      case when has_function_privilege('anon', 'public.record_survey_access(uuid,uuid)', 'EXECUTE') then 0 else 1 end
      + case when has_function_privilege('authenticated', 'public.record_survey_access(uuid,uuid)', 'EXECUTE') then 0 else 1 end
      + case when has_function_privilege('service_role', 'public.record_survey_access(uuid,uuid)', 'EXECUTE') then 0 else 1 end
      + case when exists (
          select 1
          from information_schema.routine_privileges
          where routine_schema = 'public'
            and routine_name = 'record_survey_access'
            and grantee = 'PUBLIC'
            and privilege_type = 'EXECUTE'
        ) then 1 else 0 end
    )::bigint,
    'Expected only anon, authenticated and service_role execution, with PUBLIC revoked.'

  union all

  select
    'Survey access counters still match the event ledger',
    count(*),
    'Expected access summaries to remain consistent with the append-only event ledger.'
  from public.survey_respondents as respondent
  left join (
    select
      event.respondent_id,
      count(*)::integer as event_count,
      min(event.accessed_at) as first_accessed_at,
      max(event.accessed_at) as last_accessed_at
    from public.survey_access_events as event
    group by event.respondent_id
  ) as summary on summary.respondent_id = respondent.id
  where respondent.access_count <> coalesce(summary.event_count, 0)
    or respondent.first_accessed_at is distinct from summary.first_accessed_at
    or respondent.last_accessed_at is distinct from summary.last_accessed_at
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
