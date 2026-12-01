import { useCallback, useEffect, useRef, useState } from 'react'

import { reportClientError } from '@/lib/errors/normaliseClientError'
import supabase from '@/lib/supabaseClient'

import { listBugReports, setBugReportArchived, updateBugReport } from '../services/bugReportsClient'
import type { BugReport, BugReportStatus } from '../types'

export function useBugReports() {
  const [reports, setReports] = useState<BugReport[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setReports(await listBugReports())
    } catch (requestError) {
      setError(reportClientError(requestError, 'Issue reports could not be loaded.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void refetch() }, [refetch])

  useEffect(() => {
    const refresh = () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current)
      refreshTimer.current = setTimeout(() => {
        void listBugReports().then(setReports).catch(() => undefined)
      }, 150)
    }
    const instance = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`
    const channel = supabase
      .channel(`staff-bug-reports-${instance}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bug_reports' }, refresh)
      .subscribe()
    return () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current)
      void supabase.removeChannel(channel)
    }
  }, [])

  const update = useCallback(async (input: {
    id: string
    status: BugReportStatus
    supportNote?: string
    duplicateOf?: string | null
  }) => {
    setSaving(true)
    try {
      const result = await updateBugReport(input)
      setReports((current) => current.map((report) =>
        report.id === result.report.id ? result.report : report))
      return result
    } catch (requestError) {
      reportClientError(requestError, 'The issue status could not be updated.')
      throw requestError
    } finally {
      setSaving(false)
    }
  }, [])

  const setArchived = useCallback(async (input: { id: string; archived: boolean }) => {
    setSaving(true)
    try {
      const result = await setBugReportArchived(input)
      setReports((current) => current.map((report) =>
        report.id === result.report.id ? result.report : report))
      return result
    } catch (requestError) {
      reportClientError(
        requestError,
        input.archived ? 'The issue could not be archived.' : 'The issue could not be restored.',
      )
      throw requestError
    } finally {
      setSaving(false)
    }
  }, [])

  return { reports, loading, saving, error, refetch, update, setArchived }
}
