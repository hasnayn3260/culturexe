import { useCallback, useEffect, useState } from 'react'

import { reportClientError } from '@/lib/errors/normaliseClientError'
import supabase from '@/lib/supabaseClient'

import { listFeatureRequests } from '../services/featureRequestsClient'
import type { FeatureRequest } from '../types'

export function useMyFeatureRequests(userId?: string | null, enabled = true) {
  const [requests, setRequests] = useState<FeatureRequest[]>([])
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)
  const refetch = useCallback(async () => {
    if (!enabled) return
    setLoading(true)
    try { setRequests(await listFeatureRequests('mine')); setError(null) }
    catch (requestError) { setError(reportClientError(requestError, 'Your feature suggestions could not be loaded.')) }
    finally { setLoading(false) }
  }, [enabled])
  useEffect(() => { void refetch() }, [refetch])
  useEffect(() => {
    if (!enabled || !userId) return undefined
    const channel = supabase.channel(`my-feature-requests-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'feature_requests', filter: `requester_id=eq.${userId}` }, () => { void listFeatureRequests('mine').then(setRequests).catch(() => undefined) })
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [enabled, userId])
  return { requests, loading, error, refetch }
}
