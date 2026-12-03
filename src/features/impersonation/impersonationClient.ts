import supabase from '@/lib/supabaseClient'
import { apiClientError } from '@/lib/errors/normaliseClientError'

export type ImpersonatedAccount = {
  id: string
  fullName: string | null
  email: string | null
  role: string | null
  organisationId: string | null
}

export type ImpersonationStartResponse = {
  sessionId: string
  expiresAt: string
  tokenHash: string
  verificationType: 'magiclink'
  target: ImpersonatedAccount
  impersonator: {
    id: string
    fullName: string | null
    email: string | null
  }
}

type ApiBody = {
  error?: unknown
  message?: unknown
  code?: unknown
  reference?: unknown
  [key: string]: unknown
}

async function token(): Promise<string> {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.access_token) {
    throw apiClientError(
      error ? { error: error.message } : null,
      401,
      'Your session has expired. Sign in again.',
    )
  }
  return data.session.access_token
}

async function request<T>(
  method: 'GET' | 'POST' | 'DELETE',
  path = '',
  body?: Record<string, unknown>,
): Promise<T> {
  const accessToken = await token()
  const response = await fetch(`/api/impersonation${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  let data: ApiBody | null = null
  try {
    data = await response.json() as ApiBody
  } catch {
    // The normalized fallback below is intentionally safe for the UI.
  }
  if (!response.ok) {
    throw apiClientError(data, response.status, 'The impersonation request could not be completed.')
  }
  return data as T
}

export function beginImpersonation(targetUserId: string) {
  return request<ImpersonationStartResponse>('POST', '', { targetUserId })
}

export function endImpersonation(
  sessionId: string,
  reason: 'returned' | 'sign_out' | 'expired' | 'start_failed' = 'returned',
) {
  return request<{ ended: true }>('DELETE', '', { sessionId, reason })
}

export function checkImpersonation(sessionId: string) {
  return request<{ active: boolean; expiresAt?: string; reason?: string }>(
    'GET',
    `?sessionId=${encodeURIComponent(sessionId)}`,
  )
}

