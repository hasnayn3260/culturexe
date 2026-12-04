import { randomUUID } from 'node:crypto'

import { createClient } from '@supabase/supabase-js'

import {
  sendFeatureRequestReceiptEmail,
  sendFeatureRequestStatusEmail,
  sendPostmarkEmail,
  type PostmarkAttachment,
} from '../email/postmark.js'
import { normaliseApiPayload } from '../errors.js'

type FeatureStatus = 'submitted' | 'under_review' | 'planned' | 'declined' | 'delivered' | 'duplicate'
type Profile = { id: string; full_name: string | null; email: string | null; role: string | null; org_id: string | null; active: boolean | null }
type Authenticated = { admin: ReturnType<typeof createAdminClient>; user: { id: string; email?: string }; profile: Profile }
type Upload = { file: File; name: string; contentType: string; bytes: Uint8Array }

const STAFF_ROLES = new Set(['consultant', 'admin', 'superadmin', 'super_admin'])
const STATUSES = new Set<FeatureStatus>(['submitted', 'under_review', 'planned', 'declined', 'delivered', 'duplicate'])
const CATEGORIES = new Set(['workflow', 'reporting', 'analytics', 'integration', 'accessibility', 'other'])
const PRIORITIES = new Set(['nice_to_have', 'important', 'high_value'])
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv', 'application/json'])
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MAX_FILE_BYTES = 5 * 1024 * 1024
const MAX_TOTAL_BYTES = 10 * 1024 * 1024
const MAX_FILES = 3

function env(name: string): string | undefined {
  return (globalThis as typeof globalThis & { process?: { env?: Record<string, string | undefined> } }).process?.env?.[name]
}

function json(data: unknown, status = 200): Response {
  return Response.json(normaliseApiPayload(data, status), { status, headers: { 'Cache-Control': 'no-store' } })
}

function createAdminClient() {
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
  const key = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Server configuration is incomplete.')
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

async function authenticate(request: Request): Promise<Authenticated | Response> {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim()
  if (!token) return json({ error: 'Authentication required.' }, 401)
  const admin = createAdminClient()
  const { data: { user }, error } = await admin.auth.getUser(token)
  if (error || !user) return json({ error: 'Your session is invalid or expired.' }, 401)
  const result = await admin.from('profiles').select('id,full_name,email,role,org_id,active').eq('id', user.id).maybeSingle()
  if (result.error) throw result.error
  if (!result.data || result.data.active === false) return json({ error: 'This account is not active.' }, 403)
  return { admin, user: { id: user.id, email: user.email }, profile: result.data as Profile }
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}
function optionalText(value: unknown, max: number): string | null { return text(value, max) || null }
function objectValue(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {} }
function parseJson(value: FormDataEntryValue | null): Record<string, unknown> {
  if (typeof value !== 'string') return {}
  try { return objectValue(JSON.parse(value)) } catch { return {} }
}
function safeName(value: string): string { return value.normalize('NFKC').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120) || 'attachment' }
function escapeHtml(value: unknown): string { return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character] || character) }
function formatDate(value: string): string { return new Intl.DateTimeFormat('en-ZA', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Johannesburg' }).format(new Date(value)) }
function statusLabel(status: FeatureStatus): string { return ({ submitted: 'Submitted', under_review: 'Under review', planned: 'Planned', declined: 'Declined', delivered: 'Delivered', duplicate: 'Duplicate' })[status] }
function statusMessage(status: FeatureStatus): string {
  return ({
    submitted: 'Your suggestion has been received and is waiting for product review.',
    under_review: 'The product team is reviewing the problem, value and possible implementation.',
    planned: 'This suggestion has been accepted into the product plan. Timing may still change.',
    declined: 'This suggestion is not planned at present. The update below provides any available context.',
    delivered: 'This feature has been delivered and is available in CultureXe.',
    duplicate: 'This suggestion is already being tracked under the linked feature request.',
  })[status]
}

async function uploadsFrom(form: FormData): Promise<Upload[] | Response> {
  const files = form.getAll('files').filter((entry): entry is File => typeof entry !== 'string' && entry.size > 0)
  if (files.length > MAX_FILES) return json({ error: `Attach no more than ${MAX_FILES} files.` }, 400)
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_BYTES) return json({ error: 'Combined attachments cannot exceed 10 MB.' }, 400)
  const uploads: Upload[] = []
  for (const file of files) {
    if (file.size > MAX_FILE_BYTES) return json({ error: `${file.name} exceeds the 5 MB limit.` }, 400)
    if (!ALLOWED_TYPES.has(file.type)) return json({ error: `${file.name} is not a supported file type.` }, 400)
    uploads.push({ file, name: safeName(file.name), contentType: file.type, bytes: new Uint8Array(await file.arrayBuffer()) })
  }
  return uploads
}

async function addEvent(admin: Authenticated['admin'], requestId: string, values: Record<string, unknown>) {
  const { error } = await admin.from('feature_request_events').insert({ request_id: requestId, ...values })
  if (error) console.error('feature request event insert failed', error)
}

async function withSignedAttachments(admin: Authenticated['admin'], request: Record<string, unknown>) {
  const attachments = Array.isArray(request.feature_request_attachments) ? request.feature_request_attachments as Record<string, unknown>[] : []
  return {
    ...request,
    feature_request_attachments: await Promise.all(attachments.map(async (attachment) => {
      const signed = await admin.storage.from('feature-request-attachments').createSignedUrl(String(attachment.storage_path), 900)
      return { ...attachment, storage_path: undefined, download_url: signed.data?.signedUrl || null }
    })),
  }
}

function supportEmail(request: Record<string, unknown>, organisationName: string, context: Record<string, unknown>) {
  const details = JSON.stringify({ ...request, context }, null, 2)
  const rows = [
    ['Organisation', organisationName || 'Not selected'], ['Suggested by', `${request.requester_name} <${request.requester_email}>`],
    ['Category', request.category], ['Priority', request.priority], ['Page', request.route],
  ].map(([label, value]) => `<tr><td style="padding:7px 10px;font-weight:700;border-bottom:1px solid #E8EDF3">${escapeHtml(label)}</td><td style="padding:7px 10px;border-bottom:1px solid #E8EDF3">${escapeHtml(value)}</td></tr>`).join('')
  return {
    subject: `CultureXe feature suggestion #${request.request_number}: ${request.title}`,
    htmlBody: `<div style="font-family:Arial,sans-serif;color:#0D1F3C;max-width:760px"><h1>CultureXe feature suggestion #${request.request_number}</h1><table style="border-collapse:collapse;width:100%;margin:20px 0">${rows}</table><h2>${escapeHtml(request.title)}</h2><h3>Problem or opportunity</h3><p style="white-space:pre-wrap;line-height:1.6">${escapeHtml(request.problem)}</p><h3>Desired outcome</h3><p style="white-space:pre-wrap;line-height:1.6">${escapeHtml(request.desired_outcome)}</p>${request.benefit ? `<h3>Expected benefit</h3><p style="white-space:pre-wrap">${escapeHtml(request.benefit)}</p>` : ''}<h3>Request details</h3><pre style="white-space:pre-wrap;background:#F5F8FB;padding:16px;border-radius:8px;font-size:12px">${escapeHtml(details)}</pre></div>`,
    textBody: `CultureXe feature suggestion #${request.request_number}\n\nOrganisation: ${organisationName || 'Not selected'}\nSuggested by: ${request.requester_name} <${request.requester_email}>\nCategory: ${request.category}\nPriority: ${request.priority}\nPage: ${request.route}\n\n${request.title}\n\nProblem or opportunity:\n${request.problem}\n\nDesired outcome:\n${request.desired_outcome}\n\nExpected benefit:\n${request.benefit || 'Not supplied'}\n\nRequest details (JSON):\n${details}`,
  }
}

async function createRequest(request: Request, auth: Authenticated): Promise<Response> {
  const form = await request.formData()
  const context = parseJson(form.get('context'))
  const categoryValue = text(form.get('category'), 30)
  const priorityValue = text(form.get('priority'), 30)
  const category = CATEGORIES.has(categoryValue) ? categoryValue : 'other'
  const priority = PRIORITIES.has(priorityValue) ? priorityValue : 'important'
  const title = text(form.get('title'), 200)
  const problem = text(form.get('problem'), 5000)
  const desiredOutcome = text(form.get('desiredOutcome'), 5000)
  if (title.length < 3 || problem.length < 3 || desiredOutcome.length < 3) return json({ error: 'Add a title, explain the need and describe the desired outcome.' }, 400)
  const uploads = await uploadsFrom(form)
  if (uploads instanceof Response) return uploads

  const requestedOrg = text(form.get('organisationId'), 50)
  const staff = STAFF_ROLES.has(auth.profile.role || '')
  const organisationId = staff && UUID_PATTERN.test(requestedOrg) ? requestedOrg : auth.profile.org_id
  let organisationName = ''
  if (organisationId) {
    const organisation = await auth.admin.from('organisations').select('name').eq('id', organisationId).maybeSingle()
    if (organisation.error) throw organisation.error
    organisationName = organisation.data?.name || ''
  }
  const requesterName = auth.profile.full_name || auth.profile.email || auth.user.email || 'CultureXe user'
  const requesterEmail = auth.profile.email || auth.user.email || ''
  if (!requesterEmail) return json({ error: 'Your account needs an email address before a suggestion can be submitted.' }, 400)

  const inserted = await auth.admin.from('feature_requests').insert({
    organisation_id: organisationId || null,
    requester_id: auth.user.id,
    requester_name: requesterName,
    requester_email: requesterEmail.toLowerCase(),
    requester_role: auth.profile.role,
    category,
    priority,
    title,
    problem,
    desired_outcome: desiredOutcome,
    benefit: optionalText(form.get('benefit'), 5000),
    extra_context: optionalText(form.get('extraContext'), 5000),
    url: text(context.url, 2000),
    route: text(context.route, 1000) || '/',
    page_title: optionalText(context.page_title, 300),
    app_version: optionalText(context.app_version, 200),
    browser_name: optionalText(context.browser_name, 100),
    browser_version: optionalText(context.browser_version, 80),
    os_name: optionalText(context.os_name, 100),
    device_type: ['desktop', 'tablet', 'mobile'].includes(String(context.device_type)) ? context.device_type : 'unknown',
    viewport: objectValue(context.viewport),
  }).select('*').single()
  if (inserted.error) throw inserted.error
  const feature = inserted.data as Record<string, unknown>
  const requestId = String(feature.id)
  const storedPaths: string[] = []
  try {
    for (const upload of uploads) {
      const storagePath = `${requestId}/${randomUUID()}-${upload.name}`
      const stored = await auth.admin.storage.from('feature-request-attachments').upload(storagePath, upload.bytes, { contentType: upload.contentType, upsert: false })
      if (stored.error) throw stored.error
      storedPaths.push(storagePath)
      const metadata = await auth.admin.from('feature_request_attachments').insert({ request_id: requestId, uploaded_by: auth.user.id, storage_path: storagePath, original_name: upload.file.name.slice(0, 255), content_type: upload.contentType, size_bytes: upload.file.size })
      if (metadata.error) throw metadata.error
    }
  } catch (error) {
    if (storedPaths.length) await auth.admin.storage.from('feature-request-attachments').remove(storedPaths)
    await auth.admin.from('feature_requests').delete().eq('id', requestId)
    throw error
  }

  await addEvent(auth.admin, requestId, { actor_id: auth.user.id, event_type: 'submitted', new_status: 'submitted', details: { attachment_count: uploads.length } })
  const attachments: PostmarkAttachment[] = uploads.map((upload) => ({ Name: upload.file.name, Content: Buffer.from(upload.bytes).toString('base64'), ContentType: upload.contentType }))
  const email = supportEmail(feature, organisationName, { ...context, attachment_count: uploads.length })
  const warnings: string[] = []
  try {
    const messageId = await sendPostmarkEmail({ category: 'support', to: env('FEATURE_REQUEST_TO_EMAIL') || env('SUPPORT_EMAIL') || 'support@culturexe.com', replyTo: requesterEmail, subject: email.subject, htmlBody: email.htmlBody, textBody: email.textBody, tag: 'feature-request', metadata: { email_type: 'feature-request', request_id: requestId, request_number: String(feature.request_number) }, attachments })
    await auth.admin.from('feature_requests').update({ support_email_message_id: messageId }).eq('id', requestId)
    await addEvent(auth.admin, requestId, { actor_id: auth.user.id, event_type: 'email_sent', note: 'Product notification sent.', email_message_id: messageId, details: { email_type: 'support-notification' } })
  } catch (error) {
    warnings.push('Product notification delivery is delayed.')
    await addEvent(auth.admin, requestId, { actor_id: auth.user.id, event_type: 'email_failed', note: 'Product notification failed.', details: { email_type: 'support-notification' } })
    console.error('feature request product email failed', error)
  }
  try {
    const messageId = await sendFeatureRequestReceiptEmail({ to: requesterEmail, requestId, requestNumber: String(feature.request_number), model: { recipient_name: requesterName, request_number: String(feature.request_number), title, submitted_at: formatDate(String(feature.created_at)), support_email: env('SUPPORT_EMAIL') || 'support@culturexe.com' } })
    await auth.admin.from('feature_requests').update({ receipt_email_message_id: messageId, receipt_email_sent_at: new Date().toISOString() }).eq('id', requestId)
    await addEvent(auth.admin, requestId, { actor_id: auth.user.id, event_type: 'email_sent', note: 'Requester receipt sent.', email_message_id: messageId, details: { email_type: 'requester-receipt' } })
  } catch (error) {
    warnings.push('Your email receipt is delayed.')
    await addEvent(auth.admin, requestId, { actor_id: auth.user.id, event_type: 'email_failed', note: 'Requester receipt failed.', details: { email_type: 'requester-receipt' } })
    console.error('feature request receipt email failed', error)
  }
  return json({ request: { id: requestId, requestNumber: feature.request_number, status: 'submitted' }, warnings }, 201)
}

async function listRequests(request: Request, auth: Authenticated): Promise<Response> {
  const scope = new URL(request.url).searchParams.get('scope')
  const staff = STAFF_ROLES.has(auth.profile.role || '')
  if (!staff && scope !== 'mine') return json({ error: 'Staff access is required.' }, 403)
  let query = auth.admin.from('feature_requests')
    .select('*, organisations(name), feature_request_attachments(id,original_name,content_type,size_bytes,storage_path,created_at)')
    .order('created_at', { ascending: false }).limit(250)
  if (scope === 'mine') query = query.eq('requester_id', auth.user.id)
  const result = await query
  if (result.error) throw result.error
  return json({ requests: await Promise.all((result.data || []).map((item) => withSignedAttachments(auth.admin, item))) })
}

async function updateRequest(request: Request, auth: Authenticated): Promise<Response> {
  if (!STAFF_ROLES.has(auth.profile.role || '')) return json({ error: 'Staff access is required.' }, 403)
  const input = objectValue(await request.json())
  const id = text(input.id, 50)
  const action = text(input.action, 30)
  if (!UUID_PATTERN.test(id)) return json({ error: 'Select a valid feature suggestion.' }, 400)
  if (action === 'archive' || action === 'restore') {
    const current = await auth.admin.from('feature_requests').select('id,archived_at').eq('id', id).maybeSingle()
    if (current.error) throw current.error
    if (!current.data) return json({ error: 'The feature suggestion could not be found.' }, 404)
    const archived = action === 'archive'
    const updated = await auth.admin.from('feature_requests').update({ archived_at: archived ? new Date().toISOString() : null, archived_by: archived ? auth.user.id : null, updated_at: new Date().toISOString() }).eq('id', id)
      .select('*, organisations(name), feature_request_attachments(id,original_name,content_type,size_bytes,storage_path,created_at)').single()
    if (updated.error) throw updated.error
    if (archived !== Boolean(current.data.archived_at)) await addEvent(auth.admin, id, { actor_id: auth.user.id, event_type: archived ? 'archived' : 'restored', details: { archived } })
    return json({ request: await withSignedAttachments(auth.admin, updated.data) })
  }

  const status = text(input.status, 30) as FeatureStatus
  const supportNote = optionalText(input.supportNote, 5000)
  const duplicateOf = optionalText(input.duplicateOf, 50)
  if (!STATUSES.has(status)) return json({ error: 'Select a valid feature-request status.' }, 400)
  if (status === 'duplicate' && (!duplicateOf || !UUID_PATTERN.test(duplicateOf) || duplicateOf === id)) return json({ error: 'Select the original suggestion for this duplicate.' }, 400)
  const currentResult = await auth.admin.from('feature_requests').select('*').eq('id', id).maybeSingle()
  if (currentResult.error) throw currentResult.error
  if (!currentResult.data) return json({ error: 'The feature suggestion could not be found.' }, 404)
  const current = currentResult.data as Record<string, unknown>
  const now = new Date().toISOString()
  const changed = current.status !== status
  const values: Record<string, unknown> = { status, support_note: supportNote, duplicate_of: status === 'duplicate' ? duplicateOf : null, updated_at: now }
  if (changed) { values.status_changed_at = now; values.status_changed_by = auth.user.id }
  if (status === 'delivered') values.delivered_at = now
  if (status === 'declined') values.closed_at = now
  const updated = await auth.admin.from('feature_requests').update(values).eq('id', id)
    .select('*, organisations(name), feature_request_attachments(id,original_name,content_type,size_bytes,storage_path,created_at)').single()
  if (updated.error) throw updated.error
  const responseRequest = await withSignedAttachments(auth.admin, updated.data)
  if (changed) {
    await addEvent(auth.admin, id, { actor_id: auth.user.id, event_type: 'status_changed', previous_status: current.status, new_status: status, note: supportNote, details: { duplicate_of: status === 'duplicate' ? duplicateOf : null } })
    let duplicateNumber: string | null = null
    if (status === 'duplicate' && duplicateOf) {
      const duplicate = await auth.admin.from('feature_requests').select('request_number').eq('id', duplicateOf).maybeSingle()
      duplicateNumber = duplicate.data?.request_number ? String(duplicate.data.request_number) : null
    }
    try {
      const messageId = await sendFeatureRequestStatusEmail({
        to: String(current.requester_email),
        requestId: id,
        requestNumber: String(current.request_number),
        model: {
          recipient_name: current.requester_name,
          request_number: String(current.request_number),
          status_label: statusLabel(status),
          status_message: statusMessage(status),
          title: current.title,
          update_note: supportNote || null,
          duplicate_request_number: duplicateNumber,
          updated_at: formatDate(now),
          support_email: env('SUPPORT_EMAIL') || 'support@culturexe.com',
        },
      })
      await auth.admin.from('feature_requests').update({ status_email_message_id: messageId, status_email_sent_at: now }).eq('id', id)
      await addEvent(auth.admin, id, { actor_id: auth.user.id, event_type: 'email_sent', note: `${statusLabel(status)} status email sent.`, email_message_id: messageId, details: { email_type: 'status-update', status } })
    } catch (error) {
      await addEvent(auth.admin, id, { actor_id: auth.user.id, event_type: 'email_failed', note: `${statusLabel(status)} status email failed.`, details: { email_type: 'status-update', status } })
      console.error('feature request status email failed', error)
      return json({ request: responseRequest, warning: 'The status was saved, but the requester email is delayed.' })
    }
  } else if (supportNote !== current.support_note) {
    await addEvent(auth.admin, id, { actor_id: auth.user.id, event_type: 'note_added', new_status: status, note: supportNote })
  }
  return json({ request: responseRequest })
}

async function route(request: Request): Promise<Response> {
  try {
    const authenticated = await authenticate(request)
    if (authenticated instanceof Response) return authenticated
    if (request.method === 'POST') return await createRequest(request, authenticated)
    if (request.method === 'GET') return await listRequests(request, authenticated)
    if (request.method === 'PATCH') return await updateRequest(request, authenticated)
    return json({ error: 'Method not allowed.' }, 405)
  } catch (error) {
    console.error('feature requests API error', error)
    return json({ error: error instanceof Error ? error.message : 'Unexpected server error.' }, 500)
  }
}

export default { fetch: route }
