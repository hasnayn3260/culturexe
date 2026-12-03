import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

import { describeError, normaliseApiPayload } from '../errors.js'

type ProfileRow = {
  id: string
  role: string | null
  active: boolean | null
  full_name: string | null
  email: string | null
  org_id: string | null
}

type ImpersonationRow = {
  id: string
  impersonator_id: string
  target_user_id: string
  expires_at: string
  ended_at: string | null
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const DEFAULT_DURATION_MINUTES = 60

function json(data: unknown, status = 200): Response {
  return Response.json(normaliseApiPayload(data, status), {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

function env(name: string): string | undefined {
  const runtime = globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> }
  }
  return runtime.process?.env?.[name]
}

function createAdminClient(): SupabaseClient {
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
  const key = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) {
    throw new Error('Server configuration is missing Supabase credentials.')
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

function bearerToken(request: Request): string | null {
  const match = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || null
}

async function authenticatedUser(
  request: Request,
  admin: SupabaseClient,
): Promise<{ user: User; token: string } | Response> {
  const token = bearerToken(request)
  if (!token) return json({ error: 'Authentication required.' }, 401)
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) {
    return json({ error: 'Your session is invalid or expired.' }, 401)
  }
  return { user: data.user, token }
}

async function profile(
  admin: SupabaseClient,
  id: string,
): Promise<ProfileRow | null> {
  const { data, error } = await admin
    .from('profiles')
    .select('id, role, active, full_name, email, org_id')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data as ProfileRow | null
}

async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    return await request.json() as Record<string, unknown>
  } catch {
    throw new Error('Request body must be valid JSON.')
  }
}

async function startImpersonation(
  request: Request,
  admin: SupabaseClient,
  actor: User,
) {
  const actorProfile = await profile(admin, actor.id)
  if (actorProfile?.role !== 'superadmin' || actorProfile.active === false) {
    return json({ error: 'Super-admin access is required.' }, 403)
  }

  const input = await body(request)
  const targetUserId = typeof input.targetUserId === 'string'
    ? input.targetUserId.trim()
    : ''
  if (!UUID_PATTERN.test(targetUserId)) {
    return json({ error: 'Select a valid user to impersonate.' }, 400)
  }
  if (targetUserId === actor.id) {
    return json({ error: 'You cannot impersonate your own account.' }, 400)
  }

  const [{ data: targetAuth, error: targetAuthError }, targetProfile] =
    await Promise.all([
      admin.auth.admin.getUserById(targetUserId),
      profile(admin, targetUserId),
    ])
  if (targetAuthError || !targetAuth.user || !targetProfile) {
    return json({ error: 'The selected user no longer exists.' }, 404)
  }
  if (targetProfile.role === 'superadmin') {
    return json({ error: 'Super-admin accounts cannot be impersonated.' }, 400)
  }
  const bannedUntil = targetAuth.user.banned_until
    ? new Date(targetAuth.user.banned_until).getTime()
    : 0
  if (targetProfile.active === false || bannedUntil > Date.now()) {
    return json({ error: 'Inactive accounts cannot be impersonated.' }, 400)
  }
  if (!targetAuth.user.email || !targetAuth.user.email_confirmed_at) {
    return json({ error: 'The selected account must have a verified email address.' }, 400)
  }

  const now = new Date()
  const configuredMinutes = Number(env('IMPERSONATION_EXPIRATION_MINUTES'))
  const durationMinutes = Number.isFinite(configuredMinutes) && configuredMinutes > 0
    ? Math.min(Math.floor(configuredMinutes), 60)
    : DEFAULT_DURATION_MINUTES
  const expiresAt = new Date(now.getTime() + durationMinutes * 60_000)

  const { error: supersedeError } = await admin
    .from('impersonation_sessions')
    .update({ ended_at: now.toISOString(), end_reason: 'superseded' })
    .eq('impersonator_id', actor.id)
    .is('ended_at', null)
  if (supersedeError) throw supersedeError

  const { data: session, error: sessionError } = await admin
    .from('impersonation_sessions')
    .insert({
      impersonator_id: actor.id,
      target_user_id: targetUserId,
      expires_at: expiresAt.toISOString(),
      user_agent: request.headers.get('user-agent'),
      ip_address: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
    })
    .select('id')
    .single()
  if (sessionError) throw sessionError

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email: targetAuth.user.email,
  })
  if (linkError || !link.properties?.hashed_token) {
    await admin
      .from('impersonation_sessions')
      .update({ ended_at: new Date().toISOString(), end_reason: 'start_failed' })
      .eq('id', session.id)
    throw linkError || new Error('The temporary sign-in token was not generated.')
  }

  return json({
    sessionId: session.id,
    expiresAt: expiresAt.toISOString(),
    tokenHash: link.properties.hashed_token,
    verificationType: 'magiclink',
    target: {
      id: targetUserId,
      fullName: targetProfile.full_name,
      email: targetAuth.user.email,
      role: targetProfile.role,
      organisationId: targetProfile.org_id,
    },
    impersonator: {
      id: actor.id,
      fullName: actorProfile.full_name,
      email: actor.email || actorProfile.email,
    },
  }, 201)
}

async function getSession(
  admin: SupabaseClient,
  sessionId: string,
): Promise<ImpersonationRow | null> {
  const { data, error } = await admin
    .from('impersonation_sessions')
    .select('id, impersonator_id, target_user_id, expires_at, ended_at')
    .eq('id', sessionId)
    .maybeSingle()
  if (error) throw error
  return data as ImpersonationRow | null
}

async function validateImpersonation(
  request: Request,
  admin: SupabaseClient,
  currentUser: User,
) {
  const url = new URL(request.url)
  const sessionId = url.searchParams.get('sessionId')?.trim() || ''
  if (!UUID_PATTERN.test(sessionId)) {
    return json({ error: 'A valid impersonation session is required.' }, 400)
  }
  const session = await getSession(admin, sessionId)
  if (!session || session.target_user_id !== currentUser.id) {
    return json({ error: 'This impersonation session is not available.' }, 404)
  }
  if (session.ended_at) return json({ active: false, reason: 'ended' })

  const [origin, target] = await Promise.all([
    profile(admin, session.impersonator_id),
    profile(admin, session.target_user_id),
  ])
  let reason: string | null = null
  if (new Date(session.expires_at).getTime() <= Date.now()) reason = 'expired'
  else if (origin?.role !== 'superadmin' || origin.active === false) {
    reason = 'origin_access_revoked'
  } else if (!target || target.active === false || target.role === 'superadmin') {
    reason = 'target_access_revoked'
  }

  if (reason) {
    await admin
      .from('impersonation_sessions')
      .update({ ended_at: new Date().toISOString(), end_reason: reason })
      .eq('id', session.id)
      .is('ended_at', null)
    return json({ active: false, reason })
  }

  return json({ active: true, expiresAt: session.expires_at })
}

async function stopImpersonation(
  request: Request,
  admin: SupabaseClient,
  currentUser: User,
  currentToken: string,
) {
  const input = await body(request)
  const sessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : ''
  const requestedReason = typeof input.reason === 'string' ? input.reason : ''
  const reason = ['returned', 'sign_out', 'expired', 'start_failed'].includes(requestedReason)
    ? requestedReason
    : 'returned'
  if (!UUID_PATTERN.test(sessionId)) {
    return json({ error: 'A valid impersonation session is required.' }, 400)
  }
  const session = await getSession(admin, sessionId)
  if (!session) return json({ error: 'Impersonation session not found.' }, 404)
  if (![session.target_user_id, session.impersonator_id].includes(currentUser.id)) {
    return json({ error: 'You cannot end this impersonation session.' }, 403)
  }

  if (!session.ended_at) {
    const { error } = await admin
      .from('impersonation_sessions')
      .update({ ended_at: new Date().toISOString(), end_reason: reason })
      .eq('id', session.id)
      .is('ended_at', null)
    if (error) throw error
  }

  if (currentUser.id === session.target_user_id) {
    // Revokes only the temporary refresh session. The short-lived access JWT
    // naturally expires no later than the impersonation limit.
    await admin.auth.admin.signOut(currentToken, 'local').catch(() => undefined)
  }
  return json({ ended: true })
}

async function route(request: Request): Promise<Response> {
  try {
    const admin = createAdminClient()
    const auth = await authenticatedUser(request, admin)
    if (auth instanceof Response) return auth

    if (request.method === 'POST') {
      return startImpersonation(request, admin, auth.user)
    }
    if (request.method === 'GET') {
      return validateImpersonation(request, admin, auth.user)
    }
    if (request.method === 'DELETE') {
      return stopImpersonation(request, admin, auth.user, auth.token)
    }
    return json({ error: 'Method not allowed.' }, 405)
  } catch (error) {
    console.error('impersonation API error', error)
    return json({
      error: describeError(error, 'The impersonation request could not be completed.'),
    }, 500)
  }
}

export default { fetch: route }

