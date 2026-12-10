import supabase from '../lib/supabaseClient'
import { useScopedRequest } from './useScopedRequest'

const EMPTY_REPORTS = []

async function readReports(_scope, signal) {
  const { data, error } = await supabase.from('reports')
    .select(`*, assessments ( id, name, organisations ( id, name ) )`)
    .order('created_at', { ascending: false }).abortSignal(signal)
  if (error) return { error }
  return {
    data: (data || []).map((report) => ({
      ...report,
      assessment_name: report.assessments?.name || '—',
      org_name: report.assessments?.organisations?.name || '—',
    })),
  }
}

export function useReports() {
  const { data: reports, loading, error, refetch } = useScopedRequest(readReports, {
    emptyData: EMPTY_REPORTS,
    errorMessage: 'Reports could not be loaded.',
  })

  async function updateReport(id, updates) {
    const { error: err } = await supabase
      .from('reports')
      .update(updates)
      .eq('id', id)
    if (err) throw err
    await refetch()
  }

  async function releaseReport(id) {
    await updateReport(id, {
      status:      'released',
      released_at: new Date().toISOString(),
    })
  }

  return { reports, loading, error, updateReport, releaseReport, refetch }
}
