import { useCallback, useEffect, useState } from 'react'

import supabase from '@/lib/supabaseClient'

import type {
  OrganisationAssessment,
  OrganisationOwnerDashboard,
  OrganisationAssessmentQuestion,
  OrganisationDimensionScore,
  OrganisationPerson,
  SurveyReviewComment,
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

  const loadAssessmentReviewComments = useCallback(async (surveyId: string) => {
    const { data, error } = await supabase.rpc(
      'list_survey_review_comments',
      { p_survey_id: surveyId },
    )
    if (error) throw error
    return (data || []) as SurveyReviewComment[]
  }, [])

  const addAssessmentReviewComment = useCallback(async (
    surveyId: string,
    questionId: string,
    body: string,
  ) => {
    const { error } = await supabase.rpc('add_survey_review_comment', {
      p_survey_id: surveyId,
      p_question_id: questionId,
      p_body: body,
    })
    if (error) throw error
    return loadAssessmentReviewComments(surveyId)
  }, [loadAssessmentReviewComments])

  const replyAssessmentReviewComment = useCallback(async (
    parentCommentId: string,
    body: string,
  ) => {
    const { error } = await supabase.rpc('reply_survey_review_comment', {
      p_parent_comment_id: parentCommentId,
      p_body: body,
    })
    if (error) throw error
  }, [])

  return {
    ...state,
    refresh,
    loadAssessmentQuestions,
    loadAssessmentReviewComments,
    addAssessmentReviewComment,
    replyAssessmentReviewComment,
  }
}
