import supabase from '@/lib/supabaseClient'
import { CultureXeClientError, type ApiErrorBody } from '@/lib/errors/normaliseClientError'

import type { FeatureRequest, FeatureRequestCategory, FeatureRequestPriority, FeatureRequestStatus } from '../types'

const ENDPOINT = '/api/feature-requests'

type RequestOperation = 'submit' | 'load' | 'update'

async function token(): Promise<string> {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.access_token) throw new CultureXeClientError(error || 'Authentication required.', 401)
  return data.session.access_token
}

async function responseBody(response: Response): Promise<Record<string, unknown> | null> {
  try { return await response.json() as Record<string, unknown> } catch { return null }
}

function fallbackErrorBody(status: number, operation: RequestOperation): ApiErrorBody {
  const subject = operation === 'load' ? 'Feature suggestions' : 'Your feature suggestion'

  if (status === 400) return { code: 'CXE-VAL-001', error: 'Check the suggestion details and attachments, then try again.' }
  if (status === 401) return { code: 'CXE-AUTH-002', error: 'Your session has expired. Sign in again before continuing.' }
  if (status === 403) return { code: 'CXE-AUTH-003', error: 'You do not have permission to perform this feature-suggestion action.' }
  if (status === 404) return { code: 'CXE-SRV-002', error: 'Feature suggestions are not available in this deployment. Contact support if the problem continues.' }
  if (status === 409) return { code: 'CXE-DATA-002', error: 'This feature-suggestion change conflicts with newer information. Refresh and try again.' }
  if (status === 413) return { code: 'CXE-FILE-001', error: 'The feature-suggestion attachments are too large. Remove or reduce files and try again.' }
  if (status === 429) return { code: 'CXE-RATE-001', error: 'Too many feature-suggestion requests were made. Wait a moment and try again.' }
  if (status >= 500) return { code: 'CXE-SRV-001', error: `${subject} could not be processed because the service is temporarily unavailable. Try again shortly.` }

  return { code: 'CXE-UNK-001', error: `${subject} could not be processed. Try again or contact support.` }
}

function responseError(
  response: Response,
  result: Record<string, unknown> | null,
  method: string,
  requestUrl: string,
  operation: RequestOperation,
): CultureXeClientError {
  const returnedCode = typeof result?.code === 'string' ? result.code : ''
  const body = (
    !result || ['CXE-SRV-001', 'CXE-SRV-002', 'CXE-UNK-001'].includes(returnedCode)
      ? { ...fallbackErrorBody(response.status, operation), reference: result?.reference }
      : result
  ) as ApiErrorBody
  return new CultureXeClientError(body, response.status, String(body.error || body.message || 'Feature suggestion request failed.'), {
    kind: 'failed-http-response',
    request_url: requestUrl,
    method,
    response_status: response.status,
    response_status_text: response.statusText,
    response_body: result,
  })
}

async function request(
  method: string,
  requestBody?: BodyInit,
  options: { url?: string; operation?: RequestOperation } = {},
): Promise<Record<string, unknown>> {
  const requestUrl = options.url || ENDPOINT
  const operation = options.operation || 'update'
  let response: Response
  try {
    response = await fetch(requestUrl, {
      method,
      headers: { Authorization: `Bearer ${await token()}`, ...(typeof requestBody === 'string' ? { 'Content-Type': 'application/json' } : {}) },
      body: requestBody,
    })
  } catch (error) {
    throw new CultureXeClientError(
      { code: 'CXE-NET-001', error: 'The feature suggestion service could not be reached. Check your connection and try again.' },
      undefined,
      'The feature suggestion service could not be reached. Check your connection and try again.',
      { kind: 'failed-network-request', request_url: requestUrl, method },
    )
  }
  const result = await responseBody(response)
  if (!response.ok) throw responseError(response, result, method, requestUrl, operation)
  return result || {}
}

export async function createFeatureRequest(input: {
  organisationId?: string | null
  category: FeatureRequestCategory
  priority: FeatureRequestPriority
  title: string
  problem: string
  desiredOutcome: string
  benefit?: string
  extraContext?: string
  context: Record<string, unknown>
  files: File[]
}): Promise<{ requestNumber: number; warnings: string[] }> {
  const form = new FormData()
  if (input.organisationId) form.set('organisationId', input.organisationId)
  form.set('category', input.category)
  form.set('priority', input.priority)
  form.set('title', input.title)
  form.set('problem', input.problem)
  form.set('desiredOutcome', input.desiredOutcome)
  form.set('benefit', input.benefit || '')
  form.set('extraContext', input.extraContext || '')
  form.set('context', JSON.stringify(input.context))
  input.files.forEach((file) => form.append('files', file, file.name))
  const result = await request('POST', form, { operation: 'submit' })
  const feature = result.request as { requestNumber?: number } | undefined
  return { requestNumber: Number(feature?.requestNumber), warnings: Array.isArray(result.warnings) ? result.warnings.map(String) : [] }
}

export async function listFeatureRequests(scope?: 'mine'): Promise<FeatureRequest[]> {
  const result = await request('GET', undefined, {
    url: `${ENDPOINT}${scope ? '?scope=mine' : ''}`,
    operation: 'load',
  })
  return (result?.requests || []) as FeatureRequest[]
}

export async function updateFeatureRequest(input: { id: string; status: FeatureRequestStatus; supportNote?: string; duplicateOf?: string | null }): Promise<{ request: FeatureRequest; warning?: string }> {
  const result = await request('PATCH', JSON.stringify(input))
  return { request: result.request as FeatureRequest, warning: typeof result.warning === 'string' ? result.warning : undefined }
}

export async function setFeatureRequestArchived(input: { id: string; archived: boolean }): Promise<{ request: FeatureRequest }> {
  const result = await request('PATCH', JSON.stringify({ id: input.id, action: input.archived ? 'archive' : 'restore' }))
  return { request: result.request as FeatureRequest }
}
