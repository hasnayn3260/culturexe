-- Validator for 20261130120000_survey_engagement_analytics.sql
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'Survey email engagement tables exist'::text as check_name,
    case when to_regclass('public.survey_email_messages') is not null
      and to_regclass('public.survey_email_events') is not null
      then 0 else 1 end::bigint as issue_count,
    'Expected the message and append-only Postmark event ledgers.'::text as expectation

  union all

  select
    'Survey email engagement tables enforce row security',
    count(*) filter (where not relrowsecurity),
    'Expected RLS on both survey email engagement tables.'
  from pg_class
  where oid in (
    'public.survey_email_messages'::regclass,
    'public.survey_email_events'::regclass
  )

  union all

  select
    'Anonymous and clients cannot mutate email analytics',
    (
      case when has_table_privilege('anon', 'public.survey_email_messages', 'SELECT')
        or has_table_privilege('anon', 'public.survey_email_events', 'SELECT')
        then 1 else 0 end
      + case when has_table_privilege('authenticated', 'public.survey_email_messages', 'INSERT,UPDATE,DELETE')
        or has_table_privilege('authenticated', 'public.survey_email_events', 'INSERT,UPDATE,DELETE')
        then 1 else 0 end
    )::bigint,
    'Expected no anonymous reads and service-role-only writes.'

  union all

  select
    'Survey email events are idempotent and constrained',
    case when exists (
      select 1
      from pg_constraint
      where conrelid = 'public.survey_email_events'::regclass
        and conname = 'survey_email_events_event_key_key'
    ) and exists (
      select 1
      from pg_constraint
      where conrelid = 'public.survey_email_events'::regclass
        and conname = 'survey_email_events_type_check'
    ) then 0 else 1 end,
    'Expected a unique event key and a validated Postmark event type.'

  union all

  select
    'Survey email recording functions are service-role only',
    case when
      has_function_privilege(
        'service_role',
        'public.record_survey_email_message(text,uuid,uuid,uuid,text,text,text,timestamptz)',
        'EXECUTE'
      )
      and has_function_privilege(
        'service_role',
        'public.record_survey_email_event(text,text,text,timestamptz,jsonb)',
        'EXECUTE'
      )
      and not has_function_privilege(
        'anon',
        'public.record_survey_email_message(text,uuid,uuid,uuid,text,text,text,timestamptz)',
        'EXECUTE'
      )
      and not has_function_privilege(
        'authenticated',
        'public.record_survey_email_event(text,text,text,timestamptz,jsonb)',
        'EXECUTE'
      )
      then 0 else 1 end,
    'Expected only the trusted server client to write Postmark send and event data.'

  union all

  select
    'Survey engagement functions retain fixed security settings',
    count(*) filter (
      where not routine.prosecdef
        or not (routine.proconfig @> array['search_path=""'])
    ),
    'Expected all engagement functions to be SECURITY DEFINER with empty fixed search paths.'
  from pg_proc as routine
  where routine.oid in (
    to_regprocedure('public.can_read_survey_engagement()'),
    to_regprocedure('public.record_survey_email_message(text,uuid,uuid,uuid,text,text,text,timestamptz)'),
    to_regprocedure('public.record_survey_email_event(text,text,text,timestamptz,jsonb)'),
    to_regprocedure('public.list_survey_engagement_funnel(uuid,uuid)')
  )

  union all

  select
    'Survey engagement funnel exists and excludes anonymous users',
    case when to_regprocedure('public.list_survey_engagement_funnel(uuid,uuid)') is not null
      and has_function_privilege(
        'authenticated',
        'public.list_survey_engagement_funnel(uuid,uuid)',
        'EXECUTE'
      )
      and not has_function_privilege(
        'anon',
        'public.list_survey_engagement_funnel(uuid,uuid)',
        'EXECUTE'
      )
      then 0 else 1 end,
    'Expected authenticated staff-only aggregate funnel access.'

  union all

  select
    'Survey email ledger stores no raw message or recipient content',
    count(*),
    'The analytics ledger must not store recipient emails, message bodies, tokens, URLs or raw webhook payloads.'
  from information_schema.columns
  where table_schema = 'public'
    and table_name in ('survey_email_messages', 'survey_email_events')
    and column_name in (
      'recipient',
      'recipient_email',
      'email',
      'subject',
      'html_body',
      'text_body',
      'token',
      'url',
      'original_link',
      'raw_payload',
      'ip_address'
    )
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
