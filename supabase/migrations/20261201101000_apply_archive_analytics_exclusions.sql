-- Follow-up for environments where the archive columns were applied before
-- the aggregate-function exclusions were added to the original migration.
-- The update is idempotent: functions that already contain the predicate are
-- left unchanged.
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

    if lower(definition) like '%analytics_excluded%' then
      continue;
    end if;

    updated_definition := definition;
    updated_definition := replace(
      updated_definition,
      'where survey_record.assessment_type',
      'where survey_record.analytics_excluded is false' || chr(10) ||
        '      and survey_record.assessment_type'
    );
    updated_definition := replace(
      updated_definition,
      'where survey_record.org_id',
      'where survey_record.analytics_excluded is false' || chr(10) ||
        '      and survey_record.org_id'
    );
    updated_definition := replace(
      updated_definition,
      'from public.survey as survey_record' || chr(10) || '    where (',
      'from public.survey as survey_record' || chr(10) ||
        '    where survey_record.analytics_excluded is false' || chr(10) ||
        '      and ('
    );
    updated_definition := replace(
      updated_definition,
      'where selected_survey.id = p_survey_id',
      'where selected_survey.analytics_excluded is false' || chr(10) ||
        '      and selected_survey.id = p_survey_id'
    );
    updated_definition := replace(
      updated_definition,
      'where (p_organisation_id is null or survey_row.org_id = p_organisation_id)',
      'where survey_row.analytics_excluded is false' || chr(10) ||
        '      and (p_organisation_id is null or survey_row.org_id = p_organisation_id)'
    );

    if updated_definition = definition then
      raise exception
        'Could not add analytics exclusion to %. Its definition was not changed.',
        function_signature;
    end if;

    execute updated_definition;
  end loop;
end;
$$;

notify pgrst, 'reload schema';

