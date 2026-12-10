import supabase from '../lib/supabaseClient'
import { useScopedRequest } from './useScopedRequest'

const EMPTY_TOKENS = []

async function readTokens(assessmentId, signal) {
  return supabase.from('response_tokens').select('*')
    .eq('assessment_id', assessmentId).order('created_at', { ascending: false }).abortSignal(signal)
}

export function useResponses(assessmentId) {
  const { data: tokens, loading, error, refetch } = useScopedRequest(readTokens, {
    scope: assessmentId,
    enabled: Boolean(assessmentId),
    emptyData: EMPTY_TOKENS,
    errorMessage: 'Responses could not be loaded.',
  })

  const totalInvited   = tokens.length
  const completedCount = tokens.filter(t => t.used).length
  const pendingCount   = totalInvited - completedCount
  const completionRate = totalInvited > 0 ? Math.round((completedCount / totalInvited) * 100) : 0

  return { tokens, totalInvited, completedCount, pendingCount, completionRate, loading, error, refetch }
}
