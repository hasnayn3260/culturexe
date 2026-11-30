import { useCallback, useEffect, useState } from 'react'

import { reportClientError } from '@/lib/errors/normaliseClientError'
import supabase from '@/lib/supabaseClient'

import { listMyBugReports } from '../services/bugReportsClient'
import type { BugReport } from '../types'

export function useMyBugReports(userId?: string | null, enabled = true) {
  const [reports, setReports] = useState<BugReport[]>([])
  const [loading, setLoading] = useState(Boolean(enabled && userId))
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    if (!enabled || !userId) {
      setReports([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      setReports(await listMyBugReports())
    } catch (requestError) {
      setError(reportClientError(requestError, 'Your reported issues could not be loaded.'))
    } finally {
      setLoading(false)
    }
  }, [enabled, userId])

  useEffect(() => { void refetch() }, [refetch])

  useEffect(() => {
    if (!enabled || !userId) return undefined
    const channel = supabase
      .channel(`my-bug-reports-${userId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'bug_reports', filter: `reporter_id=eq.${userId}`,
      }, () => { void refetch() })
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [enabled, refetch, userId])

  return { reports, loading, error, refetch }
}
