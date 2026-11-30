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

export type ClientThemeSummary = {
  assessmentType: HistoricalAssessmentType
  surveyId: string
  surveyTitle: string
  assessmentDate: string
  theme: string
  summary: string
  sortOrder: number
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
  summary: string
  sort_order: number
}

export function useClientHistoricalResults(
  enabled: boolean,
  previewOrganisationId?: string | null,
) {
  const [dimensions, setDimensions] = useState<ClientDimensionResult[]>([])
  const [themes, setThemes] = useState<ClientThemeSummary[]>([])
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)
  const [themeError, setThemeError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    if (!enabled) {
      setDimensions([])
      setThemes([])
      setLoading(false)
      setError(null)
      setThemeError(null)
      return
    }

    setLoading(true)
    setError(null)
    setThemeError(null)
    const parameters = { p_organisation_id: previewOrganisationId || null }
    const [dimensionResult, themeResult] = await Promise.all([
      supabase.rpc('list_client_dimension_score_history', parameters),
      supabase.rpc('list_client_theme_summaries', parameters),
    ])

    if (dimensionResult.error) {
      setDimensions([])
      setError(reportClientError(
        dimensionResult.error,
        dimensionResult.error.code === 'PGRST202'
          ? 'Historical dimension scores are not enabled yet. Ask an administrator to complete the latest database update.'
          : 'Historical dimension scores could not be loaded. Please try again.',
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
    }

    if (themeResult.error) {
      setThemes([])
      setThemeError(reportClientError(
        themeResult.error,
        themeResult.error.code === 'PGRST202'
          ? 'Published result themes are not enabled yet. Ask an administrator to complete the latest database update.'
          : 'Published result themes could not be loaded. Please try again.',
      ))
    } else {
      setThemes(((themeResult.data || []) as ThemeRow[]).map((row) => ({
        assessmentType: row.assessment_type,
        surveyId: row.survey_id,
        surveyTitle: row.survey_title,
        assessmentDate: row.assessment_date,
        theme: row.theme,
        summary: row.summary,
        sortOrder: Number(row.sort_order),
      })))
    }
    setLoading(false)
  }, [enabled, previewOrganisationId])

  useEffect(() => {
    void refetch()
  }, [refetch])

  return { dimensions, themes, loading, error, themeError, refetch }
}
