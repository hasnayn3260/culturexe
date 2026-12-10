import supabase from '../lib/supabaseClient'
import { useScopedRequest } from './useScopedRequest'

const EMPTY_CLIENT_DATA = { org: null, assessments: [], reports: [] }

async function readClientData(orgId, signal) {
  const { data: org, error: orgError } = await supabase
    .from('organisations')
    .select('*')
    .eq('id', orgId)
    .maybeSingle()
    .abortSignal(signal)
  if (orgError) return { error: orgError }

  const { data: assessmentRows, error: assessmentError } = await supabase
    .from('assessments')
    .select('*')
    .eq('org_id', orgId)
    .order('created_at', { ascending: false })
    .abortSignal(signal)
  if (assessmentError) return { data: { ...EMPTY_CLIENT_DATA, org }, error: assessmentError }

  const assessments = await Promise.all((assessmentRows || []).map(async (assessment) => {
    const [{ count: invitedCount }, { count: responseCount }] = await Promise.all([
      supabase.from('response_tokens').select('id', { count: 'exact', head: true })
        .eq('assessment_id', assessment.id).abortSignal(signal),
      supabase.from('responses').select('id', { count: 'exact', head: true })
        .eq('assessment_id', assessment.id).abortSignal(signal),
    ])
    const totalInvited = invitedCount ?? 0
    const totalResponses = responseCount ?? 0
    return {
      ...assessment,
      total_invited: totalInvited,
      total_responses: totalResponses,
      completion_rate: totalInvited > 0 ? Math.round((totalResponses / totalInvited) * 100) : 0,
    }
  }))

  const data = { org, assessments, reports: [] }
  if (!assessments.length || signal.aborted) return { data }

  const { data: reports, error: reportError } = await supabase
    .from('reports')
    .select('*')
    .in('assessment_id', assessments.map(({ id }) => id))
    .eq('status', 'released')
    .order('created_at', { ascending: false })
    .abortSignal(signal)
  return { data: { ...data, reports: reports || [] }, error: reportError }
}

export function useClientData(orgId) {
  const { data, loading, error, refetch } = useScopedRequest(readClientData, {
    scope: orgId,
    enabled: Boolean(orgId),
    emptyData: EMPTY_CLIENT_DATA,
    errorMessage: 'Client data could not be loaded.',
  })
  return { ...data, loading, error, refetch }
}
