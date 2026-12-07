import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'

import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

import { normaliseApiPayload } from '../errors.js'
import { sendClientEmailMfaCodeEmail } from '../email/postmark.js'

type Profile = {
  id: string
  full_name: string | null
  email: string | null
  role: string | null
  active: boolean | null
}

type Challenge = {
  id: string
  code_hash: string | null
  challenge_expires_at: string | null
  verified_at: string | null
  verification_expires_at: string | null
  failed_attempts: number
  last_sent_at: string | null
}

const CODE_TTL_MINUTES = 10
const VERIFICATION_TTL_HOURS = 12
const RESEND_SECONDS = 60
const MAX_ATTEMPTS = 5
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function env(name: string): string | undefined {
  return (globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> }
  }).process?.env?.[name]
}

function json(data: unknown, status = 200): Response {
  return Response.json(normaliseApiPayload(data, status), {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

function adminClient(): SupabaseClient {
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
  const key = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Server configuration is incomplete.')
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

function bearer(request: Request): string | null {
  return request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || null
}

function jwtSessionId(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as Record<string, unknown>
    return typeof payload.session_id === 'string' && UUID_PATTERN.test(payload.session_id)
      ? payload.session_id
      : null
  } catch {
    return null
  }
}

async function input(request: Request): Promise<Record<string, unknown>> {
  try {
    return await request.json() as Record<string, unknown>
  } catch {
    return {}
  }
}

async function authenticate(request: Request, admin: SupabaseClient): Promise<{
  user: User
  profile: Profile
  authSessionId: string
} | Response> {
  const token = bearer(request)
  if (!token) return json({ error: 'Sign in before verifying this device.' }, 401)
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) return json({ error: 'Your session has expired. Sign in again.' }, 401)

  const authSessionId = jwtSessionId(token)
  if (!authSessionId) return json({ error: 'This sign-in session cannot be verified. Sign in again.' }, 401)

  const profileResult = await admin
    .from('profiles')
    .select('id,full_name,email,role,active')
    .eq('id', data.user.id)
    .maybeSingle()
  if (profileResult.error) throw profileResult.error
  const profile = profileResult.data as Profile | null
  if (!profile || profile.active === false) return json({ error: 'This account is not active.' }, 403)
  if (profile.role !== 'client' && profile.role !== 'organisation_owner') {
    return json({ verified: true, required: false })
  }

  return { user: data.user, profile, authSessionId }
}

function hashCode(userId: string, sessionId: string, code: string): string {
  const secret = env('CLIENT_EMAIL_MFA_SECRET')
  if (!secret || secret.length < 32) throw new Error('Client email verification is not configured.')
  return createHmac('sha256', secret)
    .update(`${userId}:${sessionId}:${code}`)
    .digest('hex')
}

function matchesHash(expected: string, actual: string): boolean {
  const expectedBuffer = Buffer.from(expected, 'hex')
  const actualBuffer = Buffer.from(actual, 'hex')
  return expectedBuffer.length === actualBuffer.length
    && timingSafeEqual(expectedBuffer, actualBuffer)
}

function maskedEmail(email: string): string {
  const [local, domain] = email.split('@')
  if (!domain) return 'your registered email address'
  const visible = local.slice(0, Math.min(2, local.length))
  return `${visible}${'*'.repeat(Math.max(3, local.length - visible.length))}@${domain}`
}

async function challenge(admin: SupabaseClient, userId: string, authSessionId: string): Promise<Challenge | null> {
  const result = await admin
    .from('client_email_mfa_sessions')
    .select('id,code_hash,challenge_expires_at,verified_at,verification_expires_at,failed_attempts,last_sent_at')
    .eq('user_id', userId)
    .eq('auth_session_id', authSessionId)
    .maybeSingle()
  if (result.error) throw result.error
  return result.data as Challenge | null
}

function isVerified(value: Challenge | null): boolean {
  return Boolean(
    value?.verified_at
    && value.verification_expires_at
    && new Date(value.verification_expires_at).getTime() > Date.now(),
  )
}

async function trustActiveImpersonation(
  admin: SupabaseClient,
  userId: string,
  authSessionId: string,
  impersonationSessionId: unknown,
): Promise<boolean> {
  if (typeof impersonationSessionId !== 'string' || !UUID_PATTERN.test(impersonationSessionId)) return false
  const result = await admin
    .from('impersonation_sessions')
    .select('id,expires_at,ended_at')
    .eq('id', impersonationSessionId)
    .eq('target_user_id', userId)
    .maybeSingle()
  if (result.error) throw result.error
  if (!result.data || result.data.ended_at) return false
  const expiresAt = new Date(result.data.expires_at).getTime()
  if (expiresAt <= Date.now()) return false

  const now = new Date()
  const verificationExpiry = new Date(Math.min(
    expiresAt,
    now.getTime() + VERIFICATION_TTL_HOURS * 60 * 60_000,
  ))
  const update = await admin.from('client_email_mfa_sessions').upsert({
    user_id: userId,
    auth_session_id: authSessionId,
    code_hash: null,
    challenge_expires_at: null,
    verified_at: now.toISOString(),
    verification_expires_at: verificationExpiry.toISOString(),
    failed_attempts: 0,
    updated_at: now.toISOString(),
  }, { onConflict: 'user_id,auth_session_id' })
  if (update.error) throw update.error
  return true
}

async function route(request: Request): Promise<Response> {
  try {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)
    const admin = adminClient()
    const body = await input(request)
    const auth = await authenticate(request, admin)
    if (auth instanceof Response) return auth

    const email = auth.user.email || auth.profile.email || ''
    if (!email) return json({ error: 'Add a verified email address before using the client portal.' }, 400)

    if (await trustActiveImpersonation(
      admin,
      auth.user.id,
      auth.authSessionId,
      body.impersonationSessionId,
    )) {
      return json({ verified: true, required: true, impersonation: true })
    }

    const existing = await challenge(admin, auth.user.id, auth.authSessionId)
    const action = typeof body.action === 'string' ? body.action : 'status'

    if (action === 'status') {
      return json({
        required: true,
        verified: isVerified(existing),
        verifiedUntil: isVerified(existing) ? existing?.verification_expires_at : null,
        email: maskedEmail(email),
        hasActiveChallenge: Boolean(
          existing?.code_hash
          && existing.challenge_expires_at
          && new Date(existing.challenge_expires_at).getTime() > Date.now()
          && existing.failed_attempts < MAX_ATTEMPTS,
        ),
        resendAfterSeconds: existing?.last_sent_at
          ? Math.max(0, RESEND_SECONDS - Math.floor((Date.now() - new Date(existing.last_sent_at).getTime()) / 1000))
          : 0,
      })
    }

    if (action === 'request') {
      if (isVerified(existing)) return json({ required: true, verified: true })
      if (existing?.last_sent_at) {
        const remaining = RESEND_SECONDS - Math.floor((Date.now() - new Date(existing.last_sent_at).getTime()) / 1000)
        if (remaining > 0) {
          return json({
            error: `Wait ${remaining} seconds before requesting another code.`,
            retryAfterSeconds: remaining,
          }, 429)
        }
      }

      const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
      const now = new Date()
      const expiresAt = new Date(now.getTime() + CODE_TTL_MINUTES * 60_000)
      const save = await admin.from('client_email_mfa_sessions').upsert({
        user_id: auth.user.id,
        auth_session_id: auth.authSessionId,
        code_hash: hashCode(auth.user.id, auth.authSessionId, code),
        challenge_expires_at: expiresAt.toISOString(),
        verified_at: null,
        verification_expires_at: null,
        failed_attempts: 0,
        last_sent_at: now.toISOString(),
        updated_at: now.toISOString(),
      }, { onConflict: 'user_id,auth_session_id' })
      if (save.error) throw save.error

      try {
        await sendClientEmailMfaCodeEmail({
          to: email,
          userId: auth.user.id,
          authSessionId: auth.authSessionId,
          model: {
            recipient_name: auth.profile.full_name || 'there',
            verification_code: code,
            expires_in_minutes: CODE_TTL_MINUTES,
            support_email: env('POSTMARK_REPLY_TO') || 'support@culturexe.com',
          },
        })
      } catch (error) {
        // Do not make a transient mail-provider failure look like a successful
        // send or force the user to wait for the resend throttle.
        await admin
          .from('client_email_mfa_sessions')
          .update({
            code_hash: null,
            challenge_expires_at: null,
            last_sent_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', auth.user.id)
          .eq('auth_session_id', auth.authSessionId)
        console.error('client email MFA delivery error', error)
        return json({
          error: 'The verification email could not be sent. Please try again shortly.',
          code: 'CXE-EMAIL-001',
        }, 502)
      }

      return json({
        required: true,
        verified: false,
        sent: true,
        email: maskedEmail(email),
        expiresInMinutes: CODE_TTL_MINUTES,
        resendAfterSeconds: RESEND_SECONDS,
      })
    }

    if (action === 'verify') {
      const code = typeof body.code === 'string' ? body.code.replace(/\D/g, '') : ''
      if (!/^\d{6}$/.test(code)) return json({ error: 'Enter the six-digit code from your email.' }, 400)
      if (!existing?.code_hash || !existing.challenge_expires_at) {
        return json({ error: 'Request a new verification code.' }, 400)
      }
      if (new Date(existing.challenge_expires_at).getTime() <= Date.now()) {
        return json({ error: 'This verification code has expired. Request a new one.' }, 410)
      }
      if (existing.failed_attempts >= MAX_ATTEMPTS) {
        return json({ error: 'Too many incorrect attempts. Request a new code.' }, 429)
      }

      const matches = matchesHash(
        existing.code_hash,
        hashCode(auth.user.id, auth.authSessionId, code),
      )
      if (!matches) {
        const attempts = existing.failed_attempts + 1
        const update = await admin
          .from('client_email_mfa_sessions')
          .update({ failed_attempts: attempts, updated_at: new Date().toISOString() })
          .eq('id', existing.id)
        if (update.error) throw update.error
        return json({
          error: attempts >= MAX_ATTEMPTS
            ? 'Too many incorrect attempts. Request a new code.'
            : 'That verification code is incorrect.',
          attemptsRemaining: Math.max(0, MAX_ATTEMPTS - attempts),
        }, attempts >= MAX_ATTEMPTS ? 429 : 400)
      }

      const now = new Date()
      const verifiedUntil = new Date(now.getTime() + VERIFICATION_TTL_HOURS * 60 * 60_000)
      const update = await admin
        .from('client_email_mfa_sessions')
        .update({
          code_hash: null,
          challenge_expires_at: null,
          verified_at: now.toISOString(),
          verification_expires_at: verifiedUntil.toISOString(),
          failed_attempts: 0,
          updated_at: now.toISOString(),
        })
        .eq('id', existing.id)
      if (update.error) throw update.error
      return json({ required: true, verified: true, verifiedUntil: verifiedUntil.toISOString() })
    }

    return json({ error: 'Unknown email verification action.' }, 400)
  } catch (error) {
    console.error('client email MFA API error', error)
    return json({
      error: error instanceof Error && error.message === 'Client email verification is not configured.'
        ? error.message
        : 'Email verification could not be completed. Please try again.',
    }, 500)
  }
}

export default { fetch: route }
