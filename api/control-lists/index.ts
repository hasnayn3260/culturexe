import { createClient, type SupabaseClient } from '@supabase/supabase-js'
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
async function authenticate(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return { response: json({ error: 'Authentication required.' }, 401) }
  const admin = adminClient()
  const { data: { user }, error } = await admin.auth.getUser(token)
  if (error || !user) return { response: json({ error: 'Your session is invalid or expired.' }, 401) }
  const { data: profile, error: profileError } = await admin.from('profiles').select('role, active').eq('id', user.id).maybeSingle()
  if (profileError) throw profileError
  if (profile?.role !== 'superadmin' || profile.active === false) return { response: json({ error: 'Super-admin access is required.' }, 403) }
  return { admin, user }
}
function map(row: Record<string, unknown>) { return { id: row.id, organisationId: row.organisation_id, kind: row.kind, value: row.value, active: row.active, createdAt: row.created_at, updatedAt: row.updated_at } }
function validKind(value: unknown): value is Kind { return value === 'department' || value === 'job_title' }
function clean(value: unknown) { return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '' }
async function organisationExists(admin: SupabaseClient, id: string) {
  const { data, error } = await admin.from('organisations').select('id').eq('id', id).maybeSingle()
  if (error) throw error
  return Boolean(data)
}

async function route(request: Request): Promise<Response> {
  try {
    const auth = await authenticate(request)
    if ('response' in auth) return auth.response
    const { admin, user } = auth
    if (request.method === 'GET') {
      const id = new URL(request.url).searchParams.get('organisationId') || ''
      let query = admin.from('organisation_control_values').select('*').order('kind').order('value')
      if (id) { if (!UUID.test(id)) return json({ error: 'Select a valid organisation.' }, 422); query = query.eq('organisation_id', id) }
      const { data, error } = await query
      if (error) throw error
      return json({ values: (data || []).map(map) })
    }
    const body = await request.json().catch(() => null) as Record<string, unknown> | null
    if (!body) return json({ error: 'Request body must be valid JSON.' }, 400)
    if (request.method === 'POST') {
      const organisationId = clean(body.organisationId); const kind = body.kind; const value = clean(body.value)
      if (!UUID.test(organisationId) || !validKind(kind) || value.length < 2 || value.length > 120) return json({ error: 'Select an organisation and enter a valid value between 2 and 120 characters.' }, 422)
      if (!await organisationExists(admin, organisationId)) return json({ error: 'The selected organisation no longer exists.' }, 404)
      const { data, error } = await admin.from('organisation_control_values').upsert({ organisation_id: organisationId, kind, value, active: true, updated_by: user.id }, { onConflict: 'organisation_id,kind,normalised_value' }).select('*').single()
      if (error) throw error
      return json({ value: map(data) }, 201)
    }
    if (request.method === 'PATCH') {
      const id = clean(body.id); if (!UUID.test(id)) return json({ error: 'Select a valid control-list value.' }, 422)
      const changes: Record<string, unknown> = { updated_by: user.id }
      if ('value' in body) { const value = clean(body.value); if (value.length < 2 || value.length > 120) return json({ error: 'Enter a value between 2 and 120 characters.' }, 422); changes.value = value }
      if ('active' in body) { if (typeof body.active !== 'boolean') return json({ error: 'Active must be true or false.' }, 422); changes.active = body.active }
      const { data, error } = await admin.from('organisation_control_values').update(changes).eq('id', id).select('*').maybeSingle()
      if (error) throw error
      if (!data) return json({ error: 'The control-list value was not found.' }, 404)
      return json({ value: map(data) })
    }
    return json({ error: 'Method not allowed.' }, 405)
  } catch (error) {
    console.error('control lists API error', error)
    const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
    if (code === '23505') return json({ code: 'CXE-DATA-002', error: 'That value already exists for this organisation.' }, 409)
    return json({ code: 'CXE-SRV-001', error: 'Control-list management is temporarily unavailable.' }, 500)
  }
}

export default { fetch: route }

