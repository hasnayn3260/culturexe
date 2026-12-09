import { useCallback, useEffect, useMemo, useState } from 'react'
import { reportClientError } from '@/lib/errors/normaliseClientError'
import { createControlValue, listControlValues, updateControlValue } from '../services/controlListsClient'
import type { ControlListKind, ControlListValue } from '../types'

export function useControlLists() {
  const [values, setValues] = useState<ControlListValue[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true); setError(null)
    try { setValues(await listControlValues()) }
    catch (cause) { setError(reportClientError(cause, 'Could not load control-list values.')) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void refetch() }, [refetch])

  const add = useCallback(async (kind: ControlListKind, value: string) => {
    const created = await createControlValue(kind, value)
    setValues((current) => [...current.filter((item) => item.id !== created.id), created])
    return created
  }, [])

  const update = useCallback(async (id: string, changes: { value?: string; active?: boolean }) => {
    const updated = await updateControlValue(id, changes)
    setValues((current) => current.map((item) => item.id === id ? updated : item))
    return updated
  }, [])

  const byKind = useMemo(() => ({
    department: values.filter((item) => item.kind === 'department'),
    job_title: values.filter((item) => item.kind === 'job_title'),
  }), [values])

  return { values, byKind, loading, error, refetch, add, update }
}

