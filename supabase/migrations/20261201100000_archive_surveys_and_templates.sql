alter table public.survey
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users(id) on delete set null,
  add column if not exists analytics_excluded boolean not null default false;

alter table public.survey
  drop constraint if exists survey_analytics_excluded_requires_archive;

alter table public.survey
  add constraint survey_analytics_excluded_requires_archive
  check (not analytics_excluded or archived_at is not null);

create index if not exists survey_archived_at_idx
  on public.survey (archived_at);

create index if not exists survey_analytics_included_idx
  on public.survey (org_id, created_at desc)
  where analytics_excluded is false;

alter table public.survey_templates
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users(id) on delete set null;

create index if not exists survey_templates_archived_at_idx
  on public.survey_templates (archived_at);

comment on column public.survey.archived_at is
  'When set, hides the survey from active management without deleting its data.';
comment on column public.survey.analytics_excluded is
  'When true, excludes this archived survey from analytics, dashboard totals and report exports.';
comment on column public.survey_templates.archived_at is
  'When set, hides the reusable template from active use without deleting it.';

-- Existing aggregate functions are deliberately retained, including their
-- signatures, grants and security settings. Add the exclusion predicate to
-- each survey scope so archived test runs cannot leak into any existing client
-- history, preview, engagement or export path.
do $$
declare
  function_signature text;
  definition text;
  updated_definition text;
begin
  foreach function_signature in array array[
    'public.list_my_culture_score_history()',
    'public.list_organisation_culture_score_history(uuid)',
    'public.list_client_dimension_score_history(uuid)',
    'public.list_client_open_theme_history(uuid)',
    'public.list_client_theme_summaries(uuid)',
    'public.list_survey_engagement_funnel(uuid,uuid)'
  ] loop
    if to_regprocedure(function_signature) is null then
      continue;
    end if;

    select pg_get_functiondef(to_regprocedure(function_signature))
    into definition;
    updated_definition := definition;

    updated_definition := replace(
      updated_definition,
      'where survey_record.assessment_type',
      'where survey_record.analytics_excluded is false' || chr(10) || '      and survey_record.assessment_type'
    );
    updated_definition := replace(
      updated_definition,
      'where survey_record.org_id',
      'where survey_record.analytics_excluded is false' || chr(10) || '      and survey_record.org_id'
    );
    updated_definition := replace(
      updated_definition,
      'from public.survey as survey_record' || chr(10) || '    where (',
      'from public.survey as survey_record' || chr(10) || '    where survey_record.analytics_excluded is false' || chr(10) || '      and ('
    );
    updated_definition := replace(
      updated_definition,
      'where selected_survey.id = p_survey_id',
      'where selected_survey.analytics_excluded is false' || chr(10) || '      and selected_survey.id = p_survey_id'
    );
    updated_definition := replace(
      updated_definition,
      'where (p_organisation_id is null or survey_row.org_id = p_organisation_id)',
      'where survey_row.analytics_excluded is false' || chr(10) || '      and (p_organisation_id is null or survey_row.org_id = p_organisation_id)'
    );

    if updated_definition = definition then
      raise exception 'Could not add analytics exclusion to %', function_signature;
    end if;
    execute updated_definition;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
