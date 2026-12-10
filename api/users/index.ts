import { createClient, type User } from '@supabase/supabase-js'

import { normalizeUserImportPhone } from '../../shared/userImportPhone.js'
import type { AccessEmailDelivery, UserOnboardingStatus } from '../../src/features/users/types.js'
import { listTemporaryAccessHardBounces } from '../email/postmark.js'
import { describeError, normaliseApiPayload } from '../errors.js'
import { queueTemporaryAccessEmail, requeueBouncedAccessEmail } from './onboardingEmailQueue.js'
import { generateTemporaryPassword } from './temporaryPassword.js'
import { availableUsername } from './username.js'

type PlatformRole = 'client' | 'organisation_owner' | 'superadmin'

type EmploymentPosition =
  | 'Executive'
  | 'Senior Manager'
  | 'Manager'
  | 'Team Lead'
  | 'Supervisor'
  | 'Senior Employee'
  | 'Employee'
  | 'Intern'
  | 'Contractor'
  | 'Other'

type UserValues = {
  fullName: string
  email: string
  phone: string
  organisationId: string
  department: string
  branch: string
  managerId: string
  locationSite: string
  jobTitle: string
  position: EmploymentPosition | ''
  hireDate: string
  username: string
  role: PlatformRole
  active: boolean
}

type ProfileRow = {
  id: string
  email: string | null
  role: PlatformRole | null
  org_id: string | null
  full_name: string | null
  created_at: string | null
  active: boolean | null
  department: string | null
  job_title: string | null
  manager_id: string | null
  hire_date: string | null
  phone: string | null
  username: string | null
  position: EmploymentPosition | null
  branch: string | null
  location_site: string | null
  must_change_password: boolean | null
  temporary_password_issued_at: string | null
  onboarding_completed_at: string | null
  onboarding_email_message_id: string | null
  onboarding_email_sent_at: string | null
}

type ImpersonationWindow = {
  started_at: string
  expires_at: string
  ended_at: string | null
}

type OrganisationRow = {
  id: string
  name: string
  logo_path?: string | null
  banner_path?: string | null
}

type RequestBody = {
  id?: unknown
  action?: unknown
  values?: unknown
  bounceMessageId?: unknown
}

type ValidationResult =
  | { success: true; data: UserValues }
  | { success: false; message: string }

const ROLES = new Set<PlatformRole>(['client', 'organisation_owner', 'superadmin'])
const POSITIONS = new Set<EmploymentPosition>([
  'Executive',
  'Senior Manager',
  'Manager',
  'Team Lead',
  'Supervisor',
  'Senior Employee',
  'Employee',
  'Intern',
  'Contractor',
  'Other',
])
const MANAGER_POSITIONS = new Set<EmploymentPosition>([
  'Manager',
  'Senior Manager',
])
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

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

function getServerConfig() {
  const supabaseUrl = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
  const serviceKey =
    env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      'Server configuration is missing SUPABASE_URL and SUPABASE_SECRET_KEY.',
    )
  }

  return { supabaseUrl, serviceKey }
}

function createAdminClient() {
  const { supabaseUrl, serviceKey } = getServerConfig()

  return createClient(supabaseUrl, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

function bearerToken(request: Request): string | null {
  const value = request.headers.get('authorization')
  const match = value?.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || null
}

async function requireSuperadmin(request: Request) {
  const token = bearerToken(request)
  if (!token) {
    return {
      ok: false as const,
      error: json({ error: 'Authentication required.' }, 401),
    }
  }

  const admin = createAdminClient()
  const {
    data: { user },
    error: authError,
  } = await admin.auth.getUser(token)

  if (authError || !user) {
    return {
      ok: false as const,
      error: json({ error: 'Your session is invalid or expired.' }, 401),
    }
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role, active')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) throw profileError
  if (profile?.role !== 'superadmin' || profile.active === false) {
    return {
      ok: false as const,
      error: json({ error: 'Super-admin access is required.' }, 403),
    }
  }

  return { ok: true as const, admin, actor: user }
}

function cleanString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function nullable(value: string): string | null {
  return value || null
}

function normalizePhone(value: string): string {
  const phone = value.trim()
  if (!phone) return ''

  const digits = phone.replace(/\D/g, '')
  return phone.startsWith('+') ? `+${digits}` : digits
}

function validateValues(value: unknown): ValidationResult {
  if (!value || typeof value !== 'object') {
    return { success: false, message: 'User details are required.' }
  }

  const input = value as Record<string, unknown>
  const role = cleanString(input.role) as PlatformRole
  const position = cleanString(input.position) as EmploymentPosition | ''
  const phone = normalizeUserImportPhone(cleanString(input.phone))
  if (phone.error) return { success: false, message: phone.error }
  const data: UserValues = {
    fullName: cleanString(input.fullName).replace(/\s+/g, ' '),
    email: cleanString(input.email).toLowerCase(),
    phone: phone.value,
    organisationId: cleanString(input.organisationId),
    department: cleanString(input.department),
    branch: cleanString(input.branch),
    managerId: cleanString(input.managerId),
    locationSite: cleanString(input.locationSite),
    jobTitle: cleanString(input.jobTitle),
    position,
    hireDate: cleanString(input.hireDate),
    username: cleanString(input.username).toLowerCase(),
    role,
    active: input.active !== false,
  }

  if (data.fullName.length < 2 || data.fullName.length > 120) {
    return { success: false, message: 'Enter a valid full name.' }
  }
  if (!EMAIL_PATTERN.test(data.email) || data.email.length > 254) {
    return { success: false, message: 'Enter a valid email address.' }
  }
  if (!ROLES.has(data.role)) {
    return { success: false, message: 'Select a valid platform role.' }
  }
  if ((data.role === 'client' || data.role === 'organisation_owner') && !UUID_PATTERN.test(data.organisationId)) {
    return { success: false, message: 'Select an organisation for this account.' }
  }
  if (data.organisationId && !UUID_PATTERN.test(data.organisationId)) {
    return { success: false, message: 'Select a valid organisation.' }
  }
  if (data.managerId && !UUID_PATTERN.test(data.managerId)) {
    return { success: false, message: 'Select a valid manager.' }
  }
  if (data.position && !POSITIONS.has(data.position)) {
    return { success: false, message: 'Select a valid employment position.' }
  }
  if (data.hireDate && !/^\d{4}-\d{2}-\d{2}$/.test(data.hireDate)) {
    return { success: false, message: 'Enter a valid start date.' }
  }
  if (data.username && (
    data.username.length < 3 ||
    data.username.length > 50 ||
    !USERNAME_PATTERN.test(data.username)
  )) {
    return {
      success: false,
      message: 'Username must be 3–50 characters using letters, numbers, dots, underscores or hyphens.',
    }
  }

  if (data.role === 'client') {
    if (!data.department) {
      return { success: false, message: 'Enter the employee’s department.' }
    }
    if (!data.branch) {
      return { success: false, message: 'Enter the employee’s branch.' }
    }
    if (!data.locationSite) {
      return { success: false, message: 'Enter the employee’s location or site.' }
    }
    if (!data.jobTitle) {
      return { success: false, message: 'Enter the employee’s job title.' }
    }
    if (!data.position) {
      return { success: false, message: 'Select the employee’s employment level.' }
    }
    if (!data.hireDate) {
      return { success: false, message: 'Enter the employee’s start date.' }
    }
  }

  return { success: true, data }
}

async function readBody(request: Request): Promise<RequestBody> {
  try {
    return await request.json() as RequestBody
  } catch {
    throw new Error('Request body must be valid JSON.')
  }
}

async function listAllAuthUsers(admin: ReturnType<typeof createAdminClient>) {
  const users: User[] = []
  const perPage = 1000

  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage })
    if (error) throw error
    users.push(...data.users)
    if (data.users.length < perPage) break
  }

  return users
}

async function ensureUniquePhone(
  admin: ReturnType<typeof createAdminClient>,
  phone: string,
  currentUserId?: string,
) {
  const normalizedPhone = normalizePhone(phone)
  if (!normalizedPhone) return

  const [authUsers, profilesResult] = await Promise.all([
    listAllAuthUsers(admin),
    admin.from('profiles').select('id, phone').not('phone', 'is', null),
  ])
  if (profilesResult.error) throw profilesResult.error

  const authOwner = authUsers.find(
    (user) => user.phone && normalizePhone(user.phone) === normalizedPhone,
  )
  const profileOwner = (profilesResult.data || []).find(
    (profile) => profile.phone && normalizePhone(profile.phone) === normalizedPhone,
  )

  if (
    (authOwner && authOwner.id !== currentUserId) ||
    (profileOwner && profileOwner.id !== currentUserId)
  ) {
    throw new Error('Phone number already belongs to another account.')
  }
}

function providerNames(user: User): string[] {
  const identityProviders = (user.identities || [])
    .map((identity) => identity.provider)
    .filter((provider): provider is string => Boolean(provider))

  if (identityProviders.length > 0) return [...new Set(identityProviders)]

  const metadataProviders = user.app_metadata?.providers
  return Array.isArray(metadataProviders)
    ? metadataProviders.filter((provider): provider is string =>
      typeof provider === 'string')
    : []
}

function overlapsImpersonation(timestamp: string, windows: ImpersonationWindow[]) {
  const time = Date.parse(timestamp)
  return windows.some((window) => {
    const end = Math.min(
      Date.parse(window.expires_at),
      window.ended_at ? Date.parse(window.ended_at) : Infinity,
    )
    return time >= Date.parse(window.started_at) && time <= end
  })
}

function getOnboardingStatus(
  user: User,
  profile: ProfileRow | undefined,
  windows: ImpersonationWindow[],
): UserOnboardingStatus {
  const lastSignInAt = user.last_sign_in_at
  const mustChangePassword = profile?.must_change_password === true
  const completedAt = profile?.onboarding_completed_at

  // A completion recorded before an administrator's later sign-in still counts.
  if (!mustChangePassword && completedAt) {
    return overlapsImpersonation(completedAt, windows) ? 'unconfirmed' : 'verified'
  }

  const emailSentAt = profile?.onboarding_email_sent_at
  if (mustChangePassword && emailSentAt && Date.parse(emailSentAt) + 30 * 24 * 60 * 60_000 <= Date.now()) {
    return 'access_expired'
  }

  if (lastSignInAt) {
    if (overlapsImpersonation(lastSignInAt, windows)) return 'unconfirmed'
    return mustChangePassword ? 'password_change_required' : 'signed_in'
  }

  return mustChangePassword && !emailSentAt
    ? 'access_email_pending'
    : 'awaiting_sign_in'
}

function managedUser(
  user: User,
  profile: ProfileRow | undefined,
  organisations: Map<string, OrganisationRow>,
  profiles: Map<string, ProfileRow>,
  impersonationWindows: ImpersonationWindow[],
  accessEmail: AccessEmailDelivery,
) {
  const organisation = profile?.org_id
    ? organisations.get(profile.org_id) || null
    : null
  const manager = profile?.manager_id
    ? profiles.get(profile.manager_id)
    : undefined
  const providers = providerNames(user)

  return {
    id: user.id,
    fullName: profile?.full_name || null,
    email: user.email || profile?.email || null,
    authEmail: user.email || null,
    profileEmail: profile?.email || null,
    phone: profile?.phone || user.phone || null,
    authPhone: user.phone || null,
    profilePhone: profile?.phone || null,
    role: profile?.role || null,
    active: profile?.active !== false,
    organisationId: profile?.org_id || null,
    organisation,
    department: profile?.department || null,
    branch: profile?.branch || null,
    managerId: profile?.manager_id || null,
    manager: manager
      ? { id: manager.id, fullName: manager.full_name, email: manager.email }
      : null,
    locationSite: profile?.location_site || null,
    jobTitle: profile?.job_title || null,
    position: profile?.position || null,
    hireDate: profile?.hire_date || null,
    username: profile?.username || null,
    mustChangePassword: profile?.must_change_password === true,
    providers,
    providerType: providers[0] || null,
    authCreatedAt: user.created_at || null,
    emailConfirmedAt: user.email_confirmed_at || null,
    profileCreatedAt: profile?.created_at || null,
    lastSignInAt: user.last_sign_in_at || null,
    onboardingStatus: getOnboardingStatus(user, profile, impersonationWindows),
    accessEmail,
  }
}

async function listQueuedAccessEmailUsers(admin: ReturnType<typeof createAdminClient>, userId?: string) {
  const queued = new Set<string>()
  for (let offset = 0; ; offset += 500) {
    let query = admin.from('onboarding_email_queue').select('user_id')
      .in('status', ['pending', 'processing', 'paused']).order('user_id')
    if (userId) query = query.eq('user_id', userId)
    const { data, error } = await query.range(offset, offset + 499)
    if (error) throw error
    for (const row of data) queued.add(row.user_id)
    if (data.length < 500) return queued
  }
}

async function lookupHardBounces(messageId?: string) {
  try {
    const bounces = await listTemporaryAccessHardBounces(messageId)
    const byMessage = new Map<string, NonNullable<AccessEmailDelivery['bounce']>>()
    for (const { messageId, email, bouncedAt, reason } of bounces) {
      const previous = byMessage.get(messageId)
      if (!previous || Date.parse(bouncedAt) > Date.parse(previous.bouncedAt)) {
        byMessage.set(messageId, { messageId, email, bouncedAt, reason })
      }
    }
    return byMessage
  } catch {
    return null
  }
}

function accessEmailDelivery(
  profile: ProfileRow | undefined,
  queued: Set<string>,
  bounces: Awaited<ReturnType<typeof lookupHardBounces>>,
): AccessEmailDelivery {
  if (profile && queued.has(profile.id)) return { status: 'queued', bounce: null }
  const messageId = profile?.onboarding_email_message_id?.toLowerCase()
  const bounce = messageId ? bounces?.get(messageId) : undefined
  if (bounce) return { status: 'hard_bounced', bounce }
  if (messageId && !bounces) return { status: 'unavailable', bounce: null }
  return { status: messageId || profile?.onboarding_email_sent_at ? 'sent' : 'none', bounce: null }
}

async function getManagedUser(
  admin: ReturnType<typeof createAdminClient>,
  id: string,
) {
  const [{ data: authData, error: authError }, profileResult, orgResult, impersonations] =
    await Promise.all([
      admin.auth.admin.getUserById(id),
      admin.from('profiles').select('*').eq('id', id).maybeSingle(),
      admin.from('organisations').select('id, name'),
      listImpersonationWindows(admin, id),
    ])

  if (authError) throw authError
  if (profileResult.error) throw profileResult.error
  if (orgResult.error) throw orgResult.error

  const profile = profileResult.data as ProfileRow | null
  let manager: ProfileRow | null = null
  if (profile?.manager_id) {
    const result = await admin
      .from('profiles')
      .select('*')
      .eq('id', profile.manager_id)
      .maybeSingle()
    if (result.error) throw result.error
    manager = result.data as ProfileRow | null
  }

  const profileMap = new Map<string, ProfileRow>()
  if (profile) profileMap.set(profile.id, profile)
  if (manager) profileMap.set(manager.id, manager)
  const organisationMap = new Map(
    ((orgResult.data || []) as OrganisationRow[]).map((org) => [org.id, org]),
  )

  const [queued, bounces] = await Promise.all([
    listQueuedAccessEmailUsers(admin, id),
    profile?.onboarding_email_message_id ? lookupHardBounces(profile.onboarding_email_message_id) : null,
  ])
  return managedUser(
    authData.user,
    profile || undefined,
    organisationMap,
    profileMap,
    impersonations.get(id) ?? [],
    accessEmailDelivery(profile || undefined, queued, bounces),
  )
}

async function ensureReferences(
  admin: ReturnType<typeof createAdminClient>,
  values: UserValues,
  userId?: string,
) {
  if (values.organisationId) {
    const { data, error } = await admin
      .from('organisations')
      .select('id')
      .eq('id', values.organisationId)
      .maybeSingle()
    if (error) throw error
    if (!data) throw new Error('The selected organisation does not exist.')
  }

  if (values.managerId) {
    if (values.managerId === userId) {
      throw new Error('A user cannot be their own manager.')
    }

    const { data, error } = await admin
      .from('profiles')
      .select('id, org_id, active, position')
      .eq('id', values.managerId)
      .maybeSingle()
    if (error) throw error
    if (!data) throw new Error('The selected manager does not exist.')
    if (data.org_id !== nullable(values.organisationId)) {
      throw new Error('The manager must belong to the same organisation.')
    }
    if (data.active === false) {
      throw new Error('The selected manager must be active.')
    }
    if (!MANAGER_POSITIONS.has(data.position as EmploymentPosition)) {
      throw new Error(
        'The selected manager must have a Manager or Senior Manager employment level.',
      )
    }
  }
}

async function resolveUsername(
  admin: ReturnType<typeof createAdminClient>,
  values: UserValues,
  currentUserId?: string,
): Promise<string> {
  const [profilesResult, organisationResult] = await Promise.all([
    admin.from('profiles').select('id, username').not('username', 'is', null),
    values.organisationId
      ? admin.from('organisations').select('name').eq('id', values.organisationId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  if (profilesResult.error) throw profilesResult.error
  if (organisationResult.error) throw organisationResult.error

  const owners = new Map<string, string>(
    (profilesResult.data || [])
      .filter((profile) => profile.username)
      .map((profile) => [profile.username.toLowerCase(), profile.id]),
  )

  if (values.username) {
    const ownerId = owners.get(values.username)
    if (ownerId && ownerId !== currentUserId) {
      throw new Error('Username is already used by another account.')
    }
    return values.username
  }

  if (currentUserId) {
    const current = (profilesResult.data || []).find(
      (profile) => profile.id === currentUserId,
    )
    if (current?.username) return current.username.toLowerCase()
  }

  const generated = availableUsername({
    fullName: values.fullName,
    email: values.email,
    department: values.department,
    branch: values.branch,
    locationSite: values.locationSite,
    organisationName: organisationResult.data?.name || '',
  }, (username) => !owners.has(username))

  if (!generated) {
    throw new Error(
      'A unique username could not be generated without numbers. Enter a meaningful username manually.',
    )
  }
  return generated
}

function profileValues(id: string, values: UserValues, temporaryAccess = false) {
  return {
    id,
    email: values.email,
    full_name: values.fullName,
    phone: nullable(values.phone),
    role: values.role,
    org_id: nullable(values.organisationId),
    department: nullable(values.department),
    branch: nullable(values.branch),
    manager_id: nullable(values.managerId),
    location_site: nullable(values.locationSite),
    job_title: nullable(values.jobTitle),
    position: nullable(values.position),
    hire_date: nullable(values.hireDate),
    username: nullable(values.username),
    active: values.active,
    ...(temporaryAccess
      ? {
          must_change_password: true,
          temporary_password_issued_at: new Date().toISOString(),
          onboarding_completed_at: null,
        }
      : {}),
  }
}

async function ensureNotLastSuperadmin(
  admin: ReturnType<typeof createAdminClient>,
  id: string,
) {
  const { data: target, error: targetError } = await admin
    .from('profiles')
    .select('role, active')
    .eq('id', id)
    .maybeSingle()
  if (targetError) throw targetError
  if (target?.role !== 'superadmin' || target.active === false) return

  const { count, error } = await admin
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'superadmin')
    .eq('active', true)
  if (error) throw error
  if ((count || 0) <= 1) throw new Error('The last active super-admin cannot be removed.')
}

const USER_PAGE_SIZE = 1000

async function listProfiles(admin: ReturnType<typeof createAdminClient>) {
  const profiles: ProfileRow[] = []
  for (let offset = 0; ; offset += USER_PAGE_SIZE) {
    const { data, error } = await admin.from('profiles').select('*')
      .order('id').range(offset, offset + USER_PAGE_SIZE - 1)
    if (error) throw error
    profiles.push(...(data as ProfileRow[]))
    if (data.length < USER_PAGE_SIZE) return profiles
  }
}

async function listImpersonationWindows(
  admin: ReturnType<typeof createAdminClient>,
  userId?: string,
) {
  const windowsByUser = new Map<string, ImpersonationWindow[]>()

  for (let offset = 0; ; offset += USER_PAGE_SIZE) {
    const query = admin.from('impersonation_sessions')
      .select('target_user_id, started_at, expires_at, ended_at')
      .or('end_reason.is.null,end_reason.neq.start_failed')
      .order('id').range(offset, offset + USER_PAGE_SIZE - 1)
    if (userId) query.eq('target_user_id', userId)
    const { data, error } = await query
    if (error) throw error

    for (const { target_user_id, ...window } of data) {
      const windows = windowsByUser.get(target_user_id) ?? []
      windows.push(window)
      windowsByUser.set(target_user_id, windows)
    }
    if (data.length < USER_PAGE_SIZE) return windowsByUser
  }
}

async function handleGet(admin: ReturnType<typeof createAdminClient>) {
  const [authUsers, profiles, organisationsResult, impersonations, queued, bounces] = await Promise.all([
    listAllAuthUsers(admin),
    listProfiles(admin),
    admin.from('organisations').select('id, name'),
    listImpersonationWindows(admin),
    listQueuedAccessEmailUsers(admin),
    lookupHardBounces(),
  ])

  if (organisationsResult.error) throw organisationsResult.error

  const profileMap = new Map(
    profiles.map((profile) => [profile.id, profile]),
  )
  const organisationMap = new Map(
    ((organisationsResult.data || []) as OrganisationRow[])
      .map((organisation) => [organisation.id, organisation]),
  )

  return json({
    users: authUsers.map((user) =>
      managedUser(
        user,
        profileMap.get(user.id),
        organisationMap,
        profileMap,
        impersonations.get(user.id) ?? [],
        accessEmailDelivery(profileMap.get(user.id), queued, bounces),
      )),
  })
}

async function handlePost(
  request: Request,
  admin: ReturnType<typeof createAdminClient>,
) {
  const body = await readBody(request)
  const validation = validateValues(body.values)
  if (!validation.success) return json({ error: validation.message }, 400)
  const values = validation.data
  await ensureReferences(admin, values)
  await ensureUniquePhone(admin, values.phone)
  values.username = await resolveUsername(admin, values)

  const temporaryPassword = generateTemporaryPassword()
  const { data, error } = await admin.auth.admin.createUser({
    email: values.email,
    phone: nullable(values.phone) || undefined,
    password: temporaryPassword,
    email_confirm: true,
    user_metadata: { full_name: values.fullName, role: values.role },
  })
  if (error) {
    return json({
      error: `Account creation failed: ${describeError(
        error,
        'The authentication service did not provide further details.',
      )}`,
    }, 400)
  }

  try {
    const { error: profileError } = await admin
      .from('profiles')
      .upsert(profileValues(data.user.id, values, true), { onConflict: 'id' })
    if (profileError) throw profileError

    if (!values.active) {
      const { error: banError } = await admin.auth.admin.updateUserById(data.user.id, {
        ban_duration: '876000h',
      })
      if (banError) throw banError
    }

    await queueTemporaryAccessEmail(admin, data.user.id)
  } catch (creationError) {
    await admin.from('profiles').delete().eq('id', data.user.id)
    await admin.auth.admin.deleteUser(data.user.id)
    throw creationError
  }

  return json({ user: await getManagedUser(admin, data.user.id) }, 201)
}

async function handlePatch(
  request: Request,
  admin: ReturnType<typeof createAdminClient>,
  actor: User,
) {
  const body = await readBody(request)
  const id = cleanString(body.id)
  const action = cleanString(body.action)
  if (!UUID_PATTERN.test(id)) return json({ error: 'A valid user ID is required.' }, 400)

  if (action === 'resend_access_email') {
    const [{ data: authData, error: authError }, { data: profile, error: profileError }] = await Promise.all([
      admin.auth.admin.getUserById(id),
      admin.from('profiles').select('active, email, must_change_password, onboarding_completed_at, onboarding_email_message_id')
        .eq('id', id).maybeSingle(),
    ])
    if (authError) throw authError
    if (profileError) throw profileError
    const email = cleanString(authData.user?.email).toLowerCase()
    const messageId = cleanString(profile?.onboarding_email_message_id)
    if (!profile || profile.active === false || !profile.must_change_password || profile.onboarding_completed_at) {
      return json({ error: 'This account no longer qualifies for a temporary access email.' }, 409)
    }
    if (!email || email !== cleanString(profile.email).toLowerCase()) {
      return json({ error: 'Save the correct email in Edit user before resending.' }, 409)
    }
    if (!messageId || cleanString(body.bounceMessageId).toLowerCase() !== messageId.toLowerCase()) {
      return json({ error: 'The access email has changed. Refresh the user list before retrying.' }, 409)
    }

    let bounces
    try {
      bounces = (await listTemporaryAccessHardBounces(messageId))
        .filter((bounce) => bounce.messageId === messageId.toLowerCase())
    } catch {
      return json({ error: 'Postmark bounce status is unavailable. Try again shortly.' }, 503)
    }
    if (!bounces.length) return json({ error: 'Postmark has no hard bounce for this access email.' }, 409)
    if (bounces.some((bounce) => bounce.inactive && bounce.email.toLowerCase() === email)) {
      return json({ error: 'Correct the address in Edit user, or reactivate the confirmed address in Postmark before resending.' }, 409)
    }
    if (!await requeueBouncedAccessEmail(admin, id, messageId)) {
      return json({ error: 'This access email is already queued or the last send has changed. Refresh the user list.' }, 409)
    }
    return json({ id, action }, 202)
  }

  if (action === 'activate' || action === 'deactivate') {
    if (action === 'deactivate') {
      if (id === actor.id) return json({ error: 'You cannot deactivate your own account.' }, 400)
      await ensureNotLastSuperadmin(admin, id)
    }

    const active = action === 'activate'
    const { error: authError } = await admin.auth.admin.updateUserById(id, {
      ban_duration: active ? 'none' : '876000h',
    })
    if (authError) return json({ error: authError.message }, 400)

    const { error: profileError } = await admin
      .from('profiles')
      .update({ active })
      .eq('id', id)
    if (profileError) throw profileError

    return json({ id, action })
  }

  if (action !== 'update') return json({ error: 'Invalid user action.' }, 400)

  const validation = validateValues(body.values)
  if (!validation.success) return json({ error: validation.message }, 400)
  const values = validation.data
  if (id === actor.id && (values.role !== 'superadmin' || !values.active)) {
    return json({ error: 'You cannot remove your own super-admin access.' }, 400)
  }

  const { data: currentProfile, error: currentError } = await admin
    .from('profiles')
    .select('role, active')
    .eq('id', id)
    .maybeSingle()
  if (currentError) throw currentError
  if (!currentProfile) return json({ error: 'User not found.' }, 404)
  if (
    currentProfile.role === 'superadmin' &&
    currentProfile.active !== false &&
    (values.role !== 'superadmin' || !values.active)
  ) {
    await ensureNotLastSuperadmin(admin, id)
  }

  await ensureReferences(admin, values, id)
  await ensureUniquePhone(admin, values.phone, id)
  values.username = await resolveUsername(admin, values, id)
  const { error: authError } = await admin.auth.admin.updateUserById(id, {
    email: values.email,
    phone: nullable(values.phone) || undefined,
    user_metadata: { full_name: values.fullName, role: values.role },
    ban_duration: values.active ? 'none' : '876000h',
  })
  if (authError) {
    return json({
      error: `Authentication update failed: ${describeError(
        authError,
        'The authentication service did not provide further details.',
      )}`,
    }, 400)
  }

  const { error: profileError } = await admin
    .from('profiles')
    .update(profileValues(id, values))
    .eq('id', id)
  if (profileError) throw profileError

  return json({ user: await getManagedUser(admin, id) })
}

async function handleDelete(
  request: Request,
  admin: ReturnType<typeof createAdminClient>,
  actor: User,
) {
  const body = await readBody(request)
  const id = cleanString(body.id)
  if (!UUID_PATTERN.test(id)) return json({ error: 'A valid user ID is required.' }, 400)
  if (id === actor.id) return json({ error: 'You cannot delete your own account.' }, 400)

  await ensureNotLastSuperadmin(admin, id)
  const { data: profile, error: profileReadError } = await admin
    .from('profiles')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (profileReadError) throw profileReadError

  const { error: profileDeleteError } = await admin
    .from('profiles')
    .delete()
    .eq('id', id)
  if (profileDeleteError) throw profileDeleteError

  const { error: authDeleteError } = await admin.auth.admin.deleteUser(id)
  if (authDeleteError) {
    if (profile) await admin.from('profiles').insert(profile)
    return json({ error: authDeleteError.message }, 400)
  }

  return json({ id, action: 'delete' })
}

async function route(request: Request): Promise<Response> {
  try {
    const auth = await requireSuperadmin(request)
    if (!auth.ok) return auth.error

    switch (request.method) {
      case 'GET':
        return await handleGet(auth.admin)
      case 'POST':
        return await handlePost(request, auth.admin)
      case 'PATCH':
        return await handlePatch(request, auth.admin, auth.actor)
      case 'DELETE':
        return await handleDelete(request, auth.admin, auth.actor)
      default:
        return json({ error: 'Method not allowed.' }, 405)
    }
  } catch (error) {
    const message = describeError(error, 'Unexpected user-management server error.')
    console.error('admin users API error', error)
    return json({ error: message }, message.includes('valid JSON') ? 400 : 500)
  }
}

export default {
  fetch: route,
}
