import { useEffect, useState } from 'react'
import supabase from '../lib/supabaseClient'
import { useScopedRequest } from './useScopedRequest'

const EMPTY_ENTRIES = []

async function readEntries(orgId, signal) {
  const query = supabase.from('pulse_entries').select('*').order('created_at', { ascending: false })
  if (orgId) query.eq('org_id', orgId)
  return query.abortSignal(signal)
}

export function usePulse(orgId) {
  const { data: entries, loading, error, refetch } = useScopedRequest(readEntries, {
    scope: orgId,
    emptyData: EMPTY_ENTRIES,
    errorMessage: 'Pulse entries could not be loaded.',
  })

  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const stats = (() => {
    const total = entries.length
    const flagged = entries.filter(e => e.flagged).length
    const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000)
    const thisWeek = entries.filter(e => new Date(e.created_at) >= sevenDaysAgo).length
    const withSentiment = entries.filter(e => e.sentiment != null && !isNaN(Number(e.sentiment)))
    const avgSentiment = withSentiment.length > 0
      ? Math.round((withSentiment.reduce((sum, e) => sum + Number(e.sentiment), 0) / withSentiment.length) * 10) / 10
      : null
    return { total, flagged, thisWeek, avgSentiment }
  })()

  async function createEntry(text, dimensions, entryOrgId) {
    const { error: err } = await supabase
      .from('pulse_entries')
      .insert({
        org_id: entryOrgId,
        text,
        dimensions: dimensions || [],
        sentiment: null,
        flagged: false,
      })
    if (err) throw err
    await refetch()
  }

  return { entries, loading, error, stats, createEntry, refetch }
}
