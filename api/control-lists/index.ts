import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { normaliseApiPayload } from '../errors.js'

type Kind = 'department' | 'job_title'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function json(data: unknown, status = 200) { return Response.json(normaliseApiPayload(data, status), { status, headers: { 'Cache-Control': 'no-store' } }) }
function env(name: string) { return (globalThis as typeof globalThis & { process?: { env?: Record<string, string | undefined> } }).process?.env?.[name] }
function adminClient() {
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
  const key = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Server configuration is incomplete.')
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}
type AuthenticationResult =
  | { ok: false; response: Response }
  | { ok: true; admin: SupabaseClient; user: User; role: string; organisationId: string | null }

async function authenticate(request: Request): Promise<AuthenticationResult> {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return { ok: false, response: json({ error: 'Authentication required.' }, 401) }
  const admin = adminClient()
  const { data: { user }, error } = await admin.auth.getUser(token)
  if (error || !user) return { ok: false, response: json({ error: 'Your session is invalid or expired.' }, 401) }
  const { data: profile, error: profileError } = await admin.from('profiles').select('role, active, org_id').eq('id', user.id).maybeSingle()
  if (profileError) throw profileError
  if (!profile?.role || profile.active === false) return { ok: false, response: json({ error: 'An enabled profile is required.' }, 403) }
  return { ok: true, admin, user, role: profile.role, organisationId: profile.org_id }
}
function map(row: Record<string, unknown>) { return { id: row.id, kind: row.kind, value: row.value, active: row.active, createdAt: row.created_at, updatedAt: row.updated_at } }
function validKind(value: unknown): value is Kind { return value === 'department' || value === 'job_title' }
function clean(value: unknown) { return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '' }

async function listOrganisationPlaces(admin: SupabaseClient, organisationId: string | null) {
  const branches = new Set<string>()
  const sites = new Set<string>()
  if (organisationId) {
    const pageSize = 500
    for (let start = 0; ; start += pageSize) {
      const { data, error } = await admin.from('profiles')
        .select('branch, location_site')
        .eq('org_id', organisationId)
        .order('id')
        .range(start, start + pageSize - 1)
      if (error) throw error
      for (const row of data) {
        if (row.branch?.trim()) branches.add(row.branch.trim())
        if (row.location_site?.trim()) sites.add(row.location_site.trim())
      }
      if (data.length < pageSize) break
    }
  }
  return { branches: [...branches].sort(), sites: [...sites].sort() }
}

async function route(request: Request): Promise<Response> {
  try {
    const auth = await authenticate(request)
    if (!auth.ok) return auth.response
    const { admin, user } = auth
    if (request.method === 'GET' && new URL(request.url).searchParams.get('scope') === 'profile') {
      const [controls, places] = await Promise.all([
        admin.from('control_values').select('*').eq('active', true).order('kind').order('value'),
        listOrganisationPlaces(admin, auth.organisationId),
      ])
      if (controls.error) throw controls.error
      return json({ values: (controls.data || []).map(map), ...places })
    }
    if (auth.role !== 'superadmin') return json({ error: 'Super-admin access is required.' }, 403)
    if (request.method === 'GET') {
      const { data, error } = await admin.from('control_values').select('*').order('kind').order('value')
      if (error) throw error
      return json({ values: (data || []).map(map) })
    }
    const body = await request.json().catch(() => null) as Record<string, unknown> | null
    if (!body) return json({ error: 'Request body must be valid JSON.' }, 400)
    if (request.method === 'POST') {
      const kind = body.kind; const value = clean(body.value)
      if (!validKind(kind) || value.length < 2 || value.length > 120) return json({ error: 'Enter a valid value between 2 and 120 characters.' }, 422)
      const { data, error } = await admin.from('control_values').upsert({ kind, value, active: true, updated_by: user.id }, { onConflict: 'kind,normalised_value' }).select('*').single()
      if (error) throw error
      return json({ value: map(data) }, 201)
    }
    if (request.method === 'PATCH') {
      const id = clean(body.id); if (!UUID.test(id)) return json({ error: 'Select a valid control-list value.' }, 422)
      const changes: Record<string, unknown> = { updated_by: user.id }
      if ('value' in body) { const value = clean(body.value); if (value.length < 2 || value.length > 120) return json({ error: 'Enter a value between 2 and 120 characters.' }, 422); changes.value = value }
      if ('active' in body) { if (typeof body.active !== 'boolean') return json({ error: 'Active must be true or false.' }, 422); changes.active = body.active }
      const { data, error } = await admin.from('control_values').update(changes).eq('id', id).select('*').maybeSingle()
      if (error) throw error
      if (!data) return json({ error: 'The control-list value was not found.' }, 404)
      return json({ value: map(data) })
    }
    return json({ error: 'Method not allowed.' }, 405)
  } catch (error) {
    console.error('control lists API error', error)
    const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
    if (code === '23505') return json({ code: 'CXE-DATA-002', error: 'That value already exists in the shared control list.' }, 409)
    return json({ code: 'CXE-SRV-001', error: 'Control-list management is temporarily unavailable.' }, 500)
  }
}

export default { fetch: route }

