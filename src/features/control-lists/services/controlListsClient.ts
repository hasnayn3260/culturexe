import supabase from '@/lib/supabaseClient'
import { CultureXeClientError } from '@/lib/errors/normaliseClientError'
import type { ControlListKind, ControlListValue } from '../types'

const ENDPOINT = '/api/control-lists'

const UNAVAILABLE = 'Control-list management is temporarily unavailable.'

function invalidResponse() {
  return new CultureXeClientError({
    code: 'CXE-SRV-001',
    error: 'The control-list API returned an unexpected response.',
  }, 502, UNAVAILABLE)
}

function isControlValue(value: unknown): value is ControlListValue {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return typeof record.id === 'string' &&
    (record.kind === 'department' || record.kind === 'job_title') &&
    typeof record.value === 'string' &&
    typeof record.active === 'boolean' &&
    typeof record.createdAt === 'string' &&
    typeof record.updatedAt === 'string'
}

async function token() {
  const { data: { session }, error } = await supabase.auth.getSession()
  if (error || !session?.access_token) throw new CultureXeClientError(error || 'Authentication required.', 401)
  return session.access_token
}

async function request(options: RequestInit, endpoint = ENDPOINT): Promise<Record<string, unknown>> {
  const response = await fetch(endpoint, {
    ...options,
    headers: {
      Authorization: `Bearer ${await token()}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new CultureXeClientError(body, response.status, UNAVAILABLE)
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalidResponse()
  return body as Record<string, unknown>
}

export async function listControlValues(signal?: AbortSignal) {
  const { values } = await request({ signal })
  if (!Array.isArray(values) || !values.every(isControlValue)) throw invalidResponse()
  return values
}

export async function listProfileChoices(signal: AbortSignal) {
  const { values, branches, sites } = await request({ signal }, `${ENDPOINT}?scope=profile`)
  if (!Array.isArray(values) || !values.every(isControlValue) ||
      !Array.isArray(branches) || !branches.every((value): value is string => typeof value === 'string') ||
      !Array.isArray(sites) || !sites.every((value): value is string => typeof value === 'string')) {
    throw invalidResponse()
  }
  return { values, branches, sites }
}

async function saveControlValue(method: 'POST' | 'PATCH', body: object) {
  const { value } = await request({ method, body: JSON.stringify(body) })
  if (!isControlValue(value)) throw invalidResponse()
  return value
}

export function createControlValue(kind: ControlListKind, value: string) {
  return saveControlValue('POST', { kind, value })
}

export function updateControlValue(id: string, changes: { value?: string; active?: boolean }) {
  return saveControlValue('PATCH', { id, ...changes })
}

