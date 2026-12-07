import { useCallback, useEffect, useState } from 'react'

import supabase from '@/lib/supabaseClient'

import type {
  OrganisationAssessment,
  OrganisationOwnerDashboard,
  OrganisationAssessmentQuestion,
  OrganisationDimensionScore,
  OrganisationPerson,
} from '../types'

type PortalState = {
  dashboard: OrganisationOwnerDashboard | null
  people: OrganisationPerson[]
  assessments: OrganisationAssessment[]
  dimensionScores: OrganisationDimensionScore[]
  loading: boolean
  error: string | null
}

const INITIAL_STATE: PortalState = {
  dashboard: null,
  people: [],
  assessments: [],
  dimensionScores: [],
  loading: true,
  error: null,
}

function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String(error.message)
  }
  return 'Organisation information could not be loaded.'
}

export function useOrganisationOwnerPortal() {
  const [state, setState] = useState<PortalState>(INITIAL_STATE)

  const refresh = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: null }))

    try {
      const [dashboardResult, peopleResult, assessmentsResult, dimensionScoresResult] = await Promise.all([
        supabase.rpc('get_my_organisation_owner_dashboard'),
        supabase.rpc('list_my_organisation_people'),
        supabase.rpc('list_my_organisation_assessments'),
        supabase.rpc('list_my_organisation_dimension_scores'),
      ])

      const failure = dashboardResult.error || peopleResult.error || assessmentsResult.error || dimensionScoresResult.error
      if (failure) throw failure

      setState({
        dashboard: (dashboardResult.data?.[0] || null) as OrganisationOwnerDashboard | null,
        people: (peopleResult.data || []) as OrganisationPerson[],
        assessments: (assessmentsResult.data || []) as OrganisationAssessment[],
        dimensionScores: (dimensionScoresResult.data || []) as OrganisationDimensionScore[],
        loading: false,
        error: null,
      })
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: errorMessage(error),
      }))
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const loadAssessmentQuestions = useCallback(async (surveyId: string) => {
    const { data, error } = await supabase.rpc(
      'list_my_organisation_assessment_questions',
      { p_survey_id: surveyId },
    )
    if (error) throw error
    return (data || []) as OrganisationAssessmentQuestion[]
  }, [])

  return { ...state, refresh, loadAssessmentQuestions }
}
