import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { reportClientError } from '../lib/errors/normaliseClientError'

export function useScopedRequest(read, { scope, enabled = true, emptyData, errorMessage }) {
  const key = useMemo(() => ({ scope, enabled }), [scope, enabled])
  const [result, setResult] = useState(null)
  const activeSession = useRef(null)
  const current = enabled && result?.key === key ? result : null

  const load = useCallback((session) => {
    session.controller?.abort()
    const controller = new AbortController()
    session.controller = controller

    function complete({ data, error }) {
      if (controller.signal.aborted) return
      const message = error ? reportClientError(error, errorMessage) : null
      setResult((previous) => ({
        key,
        data: data ?? (message && previous?.key === key ? previous.data : emptyData),
        loading: false,
        error: message,
      }))
    }

    return read(key.scope, controller.signal)
      .then(complete, (error) => complete({ error }))
  }, [emptyData, errorMessage, key, read])

  useEffect(() => {
    if (!enabled) return
    const session = { key, controller: null }
    activeSession.current = session
    void load(session)
    return () => {
      session.controller?.abort()
      if (activeSession.current === session) activeSession.current = null
    }
  }, [enabled, key, load])

  const refetch = useCallback(async ({ silent = false } = {}) => {
    const session = activeSession.current
    if (session?.key !== key) return
    setResult((previous) => ({
      key,
      data: previous?.key === key ? previous.data : emptyData,
      loading: !silent || (previous?.key === key ? previous.loading : true),
      error: null,
    }))
    await load(session)
  }, [emptyData, key, load])

  return {
    data: current?.data ?? emptyData,
    loading: enabled && (current?.loading ?? true),
    error: current?.error ?? null,
    refetch,
  }
}
