import supabase from '@/lib/supabaseClient'
import { CultureXeClientError, type ApiErrorBody } from '@/lib/errors/normaliseClientError'
import type { BugCategory, BugReport, BugReportStatus, BugSeverity } from '../types'

const ENDPOINT = '/api/bug-reports'

type CreateInput = {
  organisationId?: string | null
  category: BugCategory
  severity: BugSeverity
  summary: string
  description: string
  extraContext?: string
  context: Record<string, unknown>
  files: File[]
}

export type AutomaticErrorInput = {
  organisationId?: string | null
  origin: 'frontend' | 'backend'
  code: string
  reference: string
  safeMessage: string
  technicalMessage?: string | null
  status?: number | null
  name?: string | null
  stack?: string | null
  context: Record<string, unknown>
}

async function token(): Promise<string> {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.access_token) throw new CultureXeClientError(error || 'Authentication required.', 401)
  return data.session.access_token
}

async function body(response: Response): Promise<Record<string, unknown> | null> {
  try { return await response.json() as Record<string, unknown> } catch { return null }
}

async function request(method: string, requestBody?: BodyInit): Promise<Record<string, unknown>> {
  let response: Response
  try {
    response = await fetch(ENDPOINT, { method, headers: { Authorization: `Bearer ${await token()}`, ...(typeof requestBody === 'string' ? { 'Content-Type': 'application/json' } : {}) }, body: requestBody })
  } catch (error) {
    throw new CultureXeClientError(error, undefined, 'The issue reporting service could not be reached.', {
      kind: 'failed-network-request',
      request_url: ENDPOINT,
      method,
    })
  }
  const result = await body(response)
  if (!response.ok) throw new CultureXeClientError(result as ApiErrorBody | null, response.status, 'The issue report request could not be completed.')
  return result || {}
}

export async function createBugReport(input: CreateInput): Promise<{ reportNumber: number; warnings: string[] }> {
  const form = new FormData()
  if (input.organisationId) form.set('organisationId', input.organisationId)
  form.set('category', input.category)
  form.set('severity', input.severity)
  form.set('summary', input.summary)
  form.set('description', input.description)
  form.set('extraContext', input.extraContext || '')
  form.set('context', JSON.stringify(input.context))
  input.files.forEach((file) => form.append('files', file, file.name))
  const result = await request('POST', form)
  const report = result.report as { reportNumber?: number } | undefined
  return { reportNumber: Number(report?.reportNumber), warnings: Array.isArray(result.warnings) ? result.warnings.map(String) : [] }
}

export async function createAutomaticErrorReport(input: AutomaticErrorInput): Promise<void> {
  await request('POST', JSON.stringify({ mode: 'automatic', ...input }))
}

export async function listBugReports(): Promise<BugReport[]> {
  const result = await request('GET')
  return (result.reports || []) as BugReport[]
}

export async function listMyBugReports(): Promise<BugReport[]> {
  const response = await fetch(`${ENDPOINT}?scope=mine`, {
    headers: { Authorization: `Bearer ${await token()}` },
  })
  const result = await body(response)
  if (!response.ok) {
    throw new CultureXeClientError(
      result as ApiErrorBody | null,
      response.status,
      'Your reported issues could not be loaded.',
    )
  }
  return (result?.reports || []) as BugReport[]
}

export async function updateBugReport(input: { id: string; status: BugReportStatus; supportNote?: string; duplicateOf?: string | null }): Promise<{ report: BugReport; warning?: string }> {
  const result = await request('PATCH', JSON.stringify(input))
  return { report: result.report as BugReport, warning: typeof result.warning === 'string' ? result.warning : undefined }
}

export async function setBugReportArchived(input: { id: string; archived: boolean }): Promise<{ report: BugReport }> {
  const result = await request('PATCH', JSON.stringify({
    id: input.id,
    action: input.archived ? 'archive' : 'restore',
  }))
  return { report: result.report as BugReport }
}
