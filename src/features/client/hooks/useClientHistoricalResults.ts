import { useCallback, useEffect, useState } from 'react'

import { reportClientError } from '@/lib/errors/normaliseClientError'
import supabase from '@/lib/supabaseClient'

export type HistoricalAssessmentType = 'culture' | '360'

export type ClientDimensionResult = {
  assessmentType: HistoricalAssessmentType
  surveyId: string
  surveyTitle: string
  assessmentDate: string
  dimension: string
  score: number
  responseCount: number
}

export type ClientThemeCoverage = {
  assessmentType: HistoricalAssessmentType
  surveyId: string
  surveyTitle: string
  assessmentDate: string
  theme: string
  promptCount: number
  responseCount: number
}

type DimensionRow = {
  assessment_type: HistoricalAssessmentType
  survey_id: string
  survey_title: string
  assessment_date: string
  dimension: string
  score: number
  response_count: number
}

type ThemeRow = {
  assessment_type: HistoricalAssessmentType
  survey_id: string
  survey_title: string
  assessment_date: string
  theme: string
  prompt_count: number
  response_count: number
}

export function useClientHistoricalResults(
  enabled: boolean,
  previewOrganisationId?: string | null,
) {
  const [dimensions, setDimensions] = useState<ClientDimensionResult[]>([])
  const [themes, setThemes] = useState<ClientThemeCoverage[]>([])
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    if (!enabled) {
      setDimensions([])
      setThemes([])
      setLoading(false)
      setError(null)
      return
    }

    setLoading(true)
    setError(null)
    const parameters = { p_organisation_id: previewOrganisationId || null }
    const [dimensionResult, themeResult] = await Promise.all([
      supabase.rpc('list_client_dimension_score_history', parameters),
      supabase.rpc('list_client_open_theme_history', parameters),
    ])

    const requestError = dimensionResult.error || themeResult.error
    if (requestError) {
      setDimensions([])
      setThemes([])
      setError(reportClientError(
        requestError,
        'Historical results are temporarily unavailable. Contact support with the reference below.',
      ))
    } else {
      setDimensions(((dimensionResult.data || []) as DimensionRow[]).map((row) => ({
        assessmentType: row.assessment_type,
        surveyId: row.survey_id,
        surveyTitle: row.survey_title,
        assessmentDate: row.assessment_date,
        dimension: row.dimension,
        score: Number(row.score),
        responseCount: Number(row.response_count),
      })))
      setThemes(((themeResult.data || []) as ThemeRow[]).map((row) => ({
        assessmentType: row.assessment_type,
        surveyId: row.survey_id,
        surveyTitle: row.survey_title,
        assessmentDate: row.assessment_date,
        theme: row.theme,
        promptCount: Number(row.prompt_count),
        responseCount: Number(row.response_count),
      })))
    }
    setLoading(false)
  }, [enabled, previewOrganisationId])

  useEffect(() => {
    void refetch()
  }, [refetch])

  return { dimensions, themes, loading, error, refetch }
}
