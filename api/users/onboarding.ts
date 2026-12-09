import { createClient } from '@supabase/supabase-js'

import { getPasswordValidationError } from '../../src/lib/passwordPolicy.js'
import { normaliseApiPayload } from '../errors.js'

const AUTH_OPTIONS = { autoRefreshToken: false, persistSession: false }
const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

function sessionId(token: string): string | null {
  try {
    const { session_id: id } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
    return typeof id === 'string' && UUID_PATTERN.test(id) ? id : null
  } catch {
    return null
  }
}

function json(data: unknown, status = 200): Response {
  return Response.json(normaliseApiPayload(data, status), {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

async function route(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim()
  if (!token) return json({ error: 'Sign in to set your password.' }, 401)

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  const publicKey = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !serviceKey || !publicKey) {
    return json({ error: 'Password setup is temporarily unavailable.' }, 503)
  }

  const input = await request.json().catch(() => null)
  const action = input?.action
  if (action !== 'status' && action !== 'resend' && action !== 'complete') {
    return json({ error: 'Choose a temporary access action.' }, 400)
  }
  const password = typeof input.password === 'string' ? input.password : ''
  if (action === 'complete') {
    const requirement = getPasswordValidationError(password)
    if (requirement) return json({ error: `Password must contain: ${requirement.toLowerCase()}.` }, 400)
  }

  try {
    const admin = createClient(url, serviceKey, { auth: AUTH_OPTIONS })
    const { data: { user }, error: authError } = await admin.auth.getUser(token)
    const authSessionId = sessionId(token)
    if (authError || !user || !authSessionId) return json({ error: 'Sign in again to set your password.' }, 401)

    const { data: access, error: accessError } = await admin.rpc('temporary_access_state', {
      p_user_id: user.id,
      p_session_id: authSessionId,
      p_action: action === 'complete' ? 'claim' : action,
    })
    if (accessError) throw accessError
    if (action !== 'complete') return json(access)
    if (access?.state === 'complete') return json({ completed: true })
    if (access?.state !== 'ready' || !access.claimedAt) {
      return json({ state: access?.state, error: 'Check your temporary access and try again.' }, 409)
    }

    const claimedAt = access.claimedAt
    try {
      // Use the signed-in user's normal Auth password update and password policy.
      const result = await fetch(new URL('/auth/v1/user', url), {
        method: 'PUT',
        headers: {
          apikey: publicKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
        signal: AbortSignal.timeout(30_000),
      })
      if (!result.ok) {
        const problem = await result.json().catch(() => null)
        const code = problem?.code || problem?.error_code
        if (code === 'same_password') {
          return json({ error: 'Choose a password different from your current password.' }, 400)
        }
        if (code === 'weak_password') {
          return json({ error: 'Choose a stronger password and try again.' }, 400)
        }
        return json({ error: 'Your password could not be updated. Sign in again and retry.' }, 400)
      }

      const { data: profile, error } = await admin.from('profiles')
        .update({
          must_change_password: false,
          temporary_password_issued_at: null,
          onboarding_completed_at: new Date().toISOString(),
          onboarding_password_change_claimed_at: null,
        })
        .eq('id', user.id)
        .eq('onboarding_password_change_claimed_at', claimedAt)
        .select('id').maybeSingle()
      if (error) throw error
      if (!profile) throw new Error('The password setup claim expired before completion.')
      return json({ completed: true })
    } finally {
      const { error } = await admin.from('profiles')
        .update({ onboarding_password_change_claimed_at: null })
        .eq('id', user.id).eq('onboarding_password_change_claimed_at', claimedAt)
      if (error) console.error('Could not release the password setup claim.', error.message)
    }
  } catch (error) {
    console.error('Temporary password setup failed.', error instanceof Error ? error.message : 'Database or Auth request failed.')
    return json({ error: 'Password setup could not be completed. Please try again.' }, 503)
  }
}

export default { fetch: route }
