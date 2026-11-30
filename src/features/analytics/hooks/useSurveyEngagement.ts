import { useCallback, useEffect, useState } from 'react'

import supabase from '@/lib/supabaseClient'

export type SurveyEngagementFunnel = {
  assignedCount: number
  emailSentCount: number
  deliveredCount: number
  openedCount: number
  clickedCount: number
  accessedCount: number
  startedCount: number
  completedCount: number
  abandonedCount: number
  repeatAccessCount: number
  bouncedCount: number
  spamComplaintCount: number
}

type FunnelRow = {
  assigned_count?: number | string | null
  email_sent_count?: number | string | null
  delivered_count?: number | string | null
  opened_count?: number | string | null
  clicked_count?: number | string | null
  accessed_count?: number | string | null
  started_count?: number | string | null
  completed_count?: number | string | null
  abandoned_count?: number | string | null
  repeat_access_count?: number | string | null
  bounced_count?: number | string | null
  spam_complaint_count?: number | string | null
}

function count(value: number | string | null | undefined): number {
  const parsed = Number(value || 0)
  return Number.isFinite(parsed) ? parsed : 0
}

function mapRow(row: FunnelRow | null | undefined): SurveyEngagementFunnel {
  return {
    assignedCount: count(row?.assigned_count),
    emailSentCount: count(row?.email_sent_count),
    deliveredCount: count(row?.delivered_count),
    openedCount: count(row?.opened_count),
    clickedCount: count(row?.clicked_count),
    accessedCount: count(row?.accessed_count),
    startedCount: count(row?.started_count),
    completedCount: count(row?.completed_count),
    abandonedCount: count(row?.abandoned_count),
    repeatAccessCount: count(row?.repeat_access_count),
    bouncedCount: count(row?.bounced_count),
    spamComplaintCount: count(row?.spam_complaint_count),
  }
}

export function useSurveyEngagement(
  organisationId: string | null,
  surveyId: string | null,
) {
  const [data, setData] = useState<SurveyEngagementFunnel>(() => mapRow(null))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data: rows, error: queryError } = await supabase.rpc(
      'list_survey_engagement_funnel',
      {
        p_organisation_id: organisationId,
        p_survey_id: surveyId,
      },
    )

    if (queryError) {
      setError('Engagement analytics could not be loaded for this scope.')
      setLoading(false)
      return
    }

    setData(mapRow(Array.isArray(rows) ? rows[0] as FunnelRow : null))
    setLoading(false)
  }, [organisationId, surveyId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { data, loading, error, refresh }
}
