import supabase from '@/lib/supabaseClient'

export type ClientEmailMfaResult = {
  required: boolean
  verified: boolean
  sent?: boolean
  email?: string
  expiresInMinutes?: number
  resendAfterSeconds?: number
  attemptsRemaining?: number
  verifiedUntil?: string
  hasActiveChallenge?: boolean
}

async function request(
  action: 'status' | 'request' | 'verify',
  values: { code?: string; impersonationSessionId?: string } = {},
): Promise<ClientEmailMfaResult> {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession()
  if (sessionError || !session?.access_token) {
    throw new Error('Your session has expired. Sign in again.')
  }

  let response: Response
  try {
    response = await fetch('/api/client-email-mfa', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action, ...values }),
    })
  } catch {
    throw new Error('Email verification is temporarily unavailable. Check your connection and try again.')
  }

  const payload = await response.json().catch(() => ({})) as ClientEmailMfaResult & { error?: string; message?: string }
  if (!response.ok) {
    throw new Error(payload.error || payload.message || 'Email verification could not be completed.')
  }
  return payload
}

export function getClientEmailMfaStatus(impersonationSessionId?: string) {
  return request('status', { impersonationSessionId })
}

export function sendClientEmailMfaCode(impersonationSessionId?: string) {
  return request('request', { impersonationSessionId })
}

export function verifyClientEmailMfaCode(code: string, impersonationSessionId?: string) {
  return request('verify', { code, impersonationSessionId })
}

