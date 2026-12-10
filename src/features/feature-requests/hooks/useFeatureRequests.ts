import { useCallback, useEffect, useState } from 'react'

import { useToast } from '@/components/toastContext'
import { reportClientError } from '@/lib/errors/normaliseClientError'
import supabase from '@/lib/supabaseClient'

import { listFeatureRequests, setFeatureRequestArchived, updateFeatureRequest } from '../services/featureRequestsClient'
import type { FeatureRequest, FeatureRequestStatus } from '../types'

export function useFeatureRequests() {
  const showToast = useToast()
  const [requests, setRequests] = useState<FeatureRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    try { setRequests(await listFeatureRequests()); setError(null) }
    catch (requestError) { setError(reportClientError(requestError, 'Feature suggestions could not be loaded.')) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void refetch() }, [refetch])
  useEffect(() => {
    const channel = supabase.channel(`staff-feature-requests-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'feature_requests' }, () => { void listFeatureRequests().then(setRequests).catch(() => undefined) })
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [])

  async function update(input: { id: string; status: FeatureRequestStatus; supportNote?: string; duplicateOf?: string | null }) {
    setSaving(true)
    try {
      const result = await updateFeatureRequest(input)
      setRequests((current) => current.map((item) => item.id === result.request.id ? result.request : item))
      return result
    } catch (requestError) { showToast(requestError, 'error'); throw requestError }
    finally { setSaving(false) }
  }

  async function setArchived(input: { id: string; archived: boolean }) {
    setSaving(true)
    try {
      const result = await setFeatureRequestArchived(input)
      setRequests((current) => current.map((item) => item.id === result.request.id ? result.request : item))
      return result
    } catch (requestError) { showToast(requestError, 'error'); throw requestError }
    finally { setSaving(false) }
  }

  return { requests, loading, saving, error, refetch, update, setArchived }
}
