import supabase from '@/lib/supabaseClient'
import { CultureXeClientError, type ApiErrorBody } from '@/lib/errors/normaliseClientError'
import type { ControlListKind, ControlListValue } from '../types'

const ENDPOINT = '/api/control-lists'

type ResponseBody = { values: ControlListValue[] }

async function token() {
  const { data: { session }, error } = await supabase.auth.getSession()
  if (error || !session?.access_token) throw new CultureXeClientError(error || 'Authentication required.', 401)
  return session.access_token
}

async function request<T>(path = '', options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${ENDPOINT}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${await token()}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })
  const body = await response.json().catch(() => null) as ApiErrorBody | T | null
  if (!response.ok) throw new CultureXeClientError(body, response.status, 'Control-list management is temporarily unavailable.')
  return body as T
}

export async function listControlValues(organisationId?: string, signal?: AbortSignal) {
  const query = organisationId ? `?organisationId=${encodeURIComponent(organisationId)}` : ''
  return (await request<ResponseBody>(query, { signal })).values
}

export async function createControlValue(organisationId: string, kind: ControlListKind, value: string) {
  return (await request<{ value: ControlListValue }>('', {
    method: 'POST', body: JSON.stringify({ organisationId, kind, value }),
  })).value
}

export async function updateControlValue(id: string, changes: { value?: string; active?: boolean }) {
  return (await request<{ value: ControlListValue }>('', {
    method: 'PATCH', body: JSON.stringify({ id, ...changes }),
  })).value
}

