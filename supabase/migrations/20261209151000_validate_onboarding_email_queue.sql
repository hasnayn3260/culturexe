-- Validator for 20261209150000_onboarding_email_queue.sql.
-- Every returned row must report PASS with issue_count = 0.

with checks as (
  select
    'Onboarding email queue table exists'::text as check_name,
    case when to_regclass('public.onboarding_email_queue') is null
      then 1 else 0 end::bigint as issue_count,
    'Expected a durable queue for temporary-access email delivery.'::text as expectation

  union all

  select
    'Onboarding email queue columns exist',
    (
      select count(*)
      from unnest(array[
        'user_id', 'status', 'attempts', 'next_attempt_at', 'claimed_at',
        'last_error_code', 'last_error_message', 'postmark_message_id',
        'sent_at', 'created_at', 'updated_at'
      ]) as required(column_name)
      where not exists (
        select 1
        from information_schema.columns as columns
        where columns.table_schema = 'public'
          and columns.table_name = 'onboarding_email_queue'
          and columns.column_name = required.column_name
      )
    ),
    'Expected queue state, retry, provider and audit columns.'

  union all

  select
    'Onboarding email queue enforces row security',
    case when exists (
      select 1
      from pg_class
      where oid = to_regclass('public.onboarding_email_queue')
        and relrowsecurity
        and relforcerowsecurity
    ) then 0 else 1 end,
    'Expected enabled and forced RLS on queued access emails.'

  union all

  select
    'One onboarding email job exists per user',
    case when exists (
      select 1
      from pg_indexes
      where schemaname = 'public'
        and tablename = 'onboarding_email_queue'
        and indexdef ilike '%unique%'
        and indexdef ilike '%(user_id)%'
    ) then 0 else 1 end,
    'Expected idempotent queueing through a unique user identifier.'

  union all

  select
    'Onboarding email claim function exists',
    case when to_regprocedure('public.claim_onboarding_email_jobs(integer)') is null
      then 1 else 0 end,
    'Expected the worker to atomically claim due email jobs.'

  union all

  select
    'Onboarding email claim function is secured',
    case when exists (
      select 1
      from pg_proc
      where oid = to_regprocedure('public.claim_onboarding_email_jobs(integer)')
        and prosecdef
        and proconfig @> array['search_path=""']
    ) then 0 else 1 end,
    'Expected SECURITY DEFINER with an empty fixed search path.'

  union all

  select
    'Only the service role can claim onboarding email jobs',
    case when
      has_function_privilege(
        'service_role',
        'public.claim_onboarding_email_jobs(integer)',
        'EXECUTE'
      )
      and not has_function_privilege(
        'anon',
        'public.claim_onboarding_email_jobs(integer)',
        'EXECUTE'
      )
      and not has_function_privilege(
        'authenticated',
        'public.claim_onboarding_email_jobs(integer)',
        'EXECUTE'
      )
    then 0 else 1 end,
    'Expected the trusted server worker to be the only queue consumer.'
)
select
  check_name,
  case when issue_count = 0 then 'PASS' else 'FAIL' end as result,
  issue_count,
  expectation
from checks
order by check_name;
