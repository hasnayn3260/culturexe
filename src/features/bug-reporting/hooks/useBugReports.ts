import { useCallback, useEffect, useState } from 'react'

import { reportClientError } from '@/lib/errors/normaliseClientError'

import { listBugReports, updateBugReport } from '../services/bugReportsClient'
import type { BugReport, BugReportStatus } from '../types'

export function useBugReports() {
  const [reports, setReports] = useState<BugReport[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  return { reports, loading, saving, error, refetch, update }
}
