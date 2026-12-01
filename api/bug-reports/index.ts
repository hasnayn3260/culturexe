import { createHash, randomUUID } from 'node:crypto'

import { createClient } from '@supabase/supabase-js'

import {
  sendBugReceiptEmail,
  sendBugStatusEmail,
  sendPostmarkEmail,
  type PostmarkAttachment,
} from '../email/postmark.js'
import { normaliseApiPayload } from '../errors.js'

type BugStatus = 'reported' | 'investigating' | 'resolved' | 'closed' | 'duplicate'
type Profile = { id: string; full_name: string | null; email: string | null; role: string | null; org_id: string | null; active: boolean | null }
type Authenticated = { admin: ReturnType<typeof createAdminClient>; user: { id: string; email?: string }; profile: Profile }
type Upload = { file: File; name: string; contentType: string; bytes: Uint8Array }

const STAFF_ROLES = new Set(['consultant', 'admin', 'superadmin', 'super_admin'])
const STATUSES = new Set<BugStatus>(['reported', 'investigating', 'resolved', 'closed', 'duplicate'])
const CATEGORIES = new Set(['ui', 'functionality', 'data', 'performance', 'access', 'other'])
const SEVERITIES = new Set(['minor', 'warning', 'blocking'])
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

function bearerToken(request: Request): string | null {
  return request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || null
}

async function authenticate(request: Request): Promise<Authenticated | Response> {
  const token = bearerToken(request)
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

function optionalText(value: unknown, max: number): string | null {
  return text(value, max) || null
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function automaticFingerprintPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/cx-[a-z0-9-]+/gi, 'cx-ref')
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, 'uuid')
    .replace(/\b\d{4,}\b/g, 'number')
    .replace(/\s+/g, ' ')
    .trim()
}

function stableComponentFingerprint(value: string | null): string {
  return (value || '')
    // Vite adds changing module timestamps and dependency versions during
    // development. They identify the same component failure and must not
    // create a fresh issue every time Fast Refresh runs.
    .replace(/\?(?:t|v)=[^):\s]+/g, '')
    .replace(/:\d+:\d+/g, '')
    .slice(0, 500)
}

function parseJson(value: FormDataEntryValue | null): Record<string, unknown> {
  if (typeof value !== 'string') return {}
  try { return objectValue(JSON.parse(value)) } catch { return {} }
}

function safeName(value: string): string {
  return value.normalize('NFKC').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120) || 'attachment'
}

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character] || character)
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-ZA', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Johannesburg' }).format(new Date(value))
}

function statusMessage(status: BugStatus): string {
  return {
    reported: 'We have received your issue and it is waiting for review.',
    investigating: 'Our support team is currently investigating the issue.',
    resolved: 'The issue has been resolved. Please try the affected function again.',
    closed: 'This report has been closed. No further action is currently required.',
    duplicate: 'This issue was already reported and is being tracked under the linked report.',
  }[status]
}

function statusLabel(status: BugStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1)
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

function reportEmail(report: Record<string, unknown>, organisationName: string, details: Record<string, unknown>) {
  const number = report.report_number
  const detailsJson = JSON.stringify({ ...report, context: details }, null, 2)
  const rows = [
    ['Organisation', organisationName || 'Not selected'], ['Reported by', `${report.reporter_name} <${report.reporter_email}>`],
    ['Category', report.category], ['Severity', report.severity], ['Page', report.route], ['Browser', `${report.browser_name || 'Unknown'} ${report.browser_version || ''}`],
    ['Device', `${report.os_name || 'Unknown'} · ${report.device_type || 'unknown'}`],
  ].map(([label, value]) => `<tr><td style="padding:7px 10px;font-weight:700;border-bottom:1px solid #E8EDF3">${escapeHtml(label)}</td><td style="padding:7px 10px;border-bottom:1px solid #E8EDF3">${escapeHtml(value)}</td></tr>`).join('')
  return {
    subject: `CultureXe bug report #${number}: ${report.summary}`,
    htmlBody: `<div style="font-family:Arial,sans-serif;color:#0D1F3C;max-width:760px"><h1>CultureXe bug report #${number}</h1><table style="border-collapse:collapse;width:100%;margin:20px 0">${rows}</table><h2>${escapeHtml(report.summary)}</h2><p style="white-space:pre-wrap;line-height:1.6">${escapeHtml(report.description)}</p>${report.extra_context ? `<h3>Extra context</h3><p style="white-space:pre-wrap">${escapeHtml(report.extra_context)}</p>` : ''}<h3>Report details</h3><pre style="white-space:pre-wrap;background:#F5F8FB;padding:16px;border-radius:8px;font-size:12px">${escapeHtml(detailsJson)}</pre></div>`,
    textBody: `CultureXe bug report #${number}\n\nOrganisation: ${organisationName || 'Not selected'}\nReported by: ${report.reporter_name} <${report.reporter_email}>\nCategory: ${report.category}\nSeverity: ${report.severity}\nPage: ${report.route}\n\n${report.summary}\n\n${report.description}\n\nExtra context:\n${report.extra_context || 'None'}\n\nReport details (JSON):\n${detailsJson}`,
  }
}

async function addEvent(admin: Authenticated['admin'], reportId: string, values: Record<string, unknown>) {
  const { error } = await admin.from('bug_report_events').insert({ report_id: reportId, ...values })
  if (error) console.error('bug report event insert failed', error)
}

async function withSignedAttachments(
  admin: Authenticated['admin'],
  report: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const attachments = Array.isArray(report.bug_report_attachments)
    ? report.bug_report_attachments as Record<string, unknown>[]
    : []
  return {
    ...report,
    bug_report_attachments: await Promise.all(attachments.map(async (attachment) => {
      const signed = await admin.storage
        .from('bug-report-attachments')
        .createSignedUrl(String(attachment.storage_path), 900)
      return {
        ...attachment,
        storage_path: undefined,
        download_url: signed.data?.signedUrl || null,
      }
    })),
  }
}

async function createReport(request: Request, auth: Authenticated): Promise<Response> {
  const form = await request.formData()
  const context = parseJson(form.get('context'))
  const category = CATEGORIES.has(text(form.get('category'), 30)) ? text(form.get('category'), 30) : 'other'
  const severity = SEVERITIES.has(text(form.get('severity'), 30)) ? text(form.get('severity'), 30) : 'warning'
  const summary = text(form.get('summary'), 200)
  const description = text(form.get('description'), 5000)
  if (summary.length < 3 || description.length < 3) return json({ error: 'Add a summary and describe what happened.' }, 400)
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

  const route = text(context.route, 1000) || '/'
  const component = optionalText(context.component, 200)
  const source = context.source === 'context-menu' ? 'context-menu' : 'button'
  const fingerprint = createHash('sha256').update([category, source, component, route, summary.toLowerCase()].join('|')).digest('hex')
  const occurredAt = text(context.occurred_at, 80)
  const reporterName = auth.profile.full_name || auth.profile.email || auth.user.email || 'CultureXe user'
  const reporterEmail = auth.profile.email || auth.user.email || ''
  if (!reporterEmail) return json({ error: 'Your account needs an email address before a report can be submitted.' }, 400)

  const insert = await auth.admin.from('bug_reports').insert({
    organisation_id: organisationId || null, reporter_id: auth.user.id, reporter_name: reporterName,
    reporter_email: reporterEmail.toLowerCase(), reporter_role: auth.profile.role, category, severity,
    source, summary, description, extra_context: optionalText(form.get('extraContext'), 5000),
    url: text(context.url, 2000), route, page_title: optionalText(context.page_title, 300), component,
    status_code: optionalText(context.status_code, 80), browser_name: optionalText(context.browser_name, 100),
    browser_version: optionalText(context.browser_version, 80), os_name: optionalText(context.os_name, 100),
    device_type: ['desktop', 'tablet', 'mobile'].includes(String(context.device_type)) ? context.device_type : 'unknown',
    app_version: optionalText(context.app_version, 200), user_agent: optionalText(context.user_agent, 1200),
    viewport: objectValue(context.viewport), target: objectValue(context.target), diagnostic_context: objectValue(context.extra),
    fingerprint, occurred_at: occurredAt && !Number.isNaN(Date.parse(occurredAt)) ? occurredAt : new Date().toISOString(),
  }).select('*').single()
  if (insert.error) throw insert.error
  const report = insert.data as Record<string, unknown>
  const reportId = String(report.id)
  const storedPaths: string[] = []

  try {
    for (const upload of uploads) {
      const storagePath = `${reportId}/${randomUUID()}-${upload.name}`
      const stored = await auth.admin.storage.from('bug-report-attachments').upload(storagePath, upload.bytes, { contentType: upload.contentType, upsert: false })
      if (stored.error) throw stored.error
      storedPaths.push(storagePath)
      const metadata = await auth.admin.from('bug_report_attachments').insert({ report_id: reportId, uploaded_by: auth.user.id, storage_path: storagePath, original_name: upload.file.name.slice(0, 255), content_type: upload.contentType, size_bytes: upload.file.size })
      if (metadata.error) throw metadata.error
    }
  } catch (error) {
    if (storedPaths.length) await auth.admin.storage.from('bug-report-attachments').remove(storedPaths)
    await auth.admin.from('bug_reports').delete().eq('id', reportId)
    throw error
  }

  await addEvent(auth.admin, reportId, { actor_id: auth.user.id, event_type: 'reported', new_status: 'reported', details: { source, attachment_count: uploads.length } })
  const attachments: PostmarkAttachment[] = uploads.map((upload) => ({ Name: upload.file.name, Content: Buffer.from(upload.bytes).toString('base64'), ContentType: upload.contentType }))
  const email = reportEmail(report, organisationName, { ...context, attachment_count: uploads.length, attachments: uploads.map(({ file }) => ({ name: file.name, size: file.size, type: file.type })) })
  const supportTo = env('BUG_REPORT_TO_EMAIL') || env('SUPPORT_EMAIL') || 'support@culturexe.com'
  const deliveryWarnings: string[] = []
  try {
    const messageId = await sendPostmarkEmail({ category: 'support', to: supportTo, replyTo: reporterEmail, subject: email.subject, htmlBody: email.htmlBody, textBody: email.textBody, tag: 'bug-report', metadata: { email_type: 'bug-report', report_id: reportId, report_number: String(report.report_number) }, attachments })
    await auth.admin.from('bug_reports').update({ support_email_message_id: messageId }).eq('id', reportId)
    await addEvent(auth.admin, reportId, { actor_id: auth.user.id, event_type: 'email_sent', note: 'Support notification sent.', email_message_id: messageId, details: { email_type: 'support-notification' } })
  } catch (error) {
    deliveryWarnings.push('Support notification delivery is delayed.')
    await addEvent(auth.admin, reportId, { actor_id: auth.user.id, event_type: 'email_failed', note: 'Support notification failed.', details: { email_type: 'support-notification' } })
    console.error('bug report support email failed', error)
  }
  try {
    const messageId = await sendBugReceiptEmail({ to: reporterEmail, reportId, reportNumber: String(report.report_number), model: { recipient_name: reporterName, report_number: String(report.report_number), summary, submitted_at: formatDate(String(report.created_at)), support_email: env('SUPPORT_EMAIL') || 'support@culturexe.com' } })
    await auth.admin.from('bug_reports').update({ receipt_email_message_id: messageId, receipt_email_sent_at: new Date().toISOString() }).eq('id', reportId)
    await addEvent(auth.admin, reportId, { actor_id: auth.user.id, event_type: 'email_sent', note: 'Reporter receipt sent.', email_message_id: messageId, details: { email_type: 'reporter-receipt' } })
  } catch (error) {
    deliveryWarnings.push('Your email receipt is delayed.')
    await addEvent(auth.admin, reportId, { actor_id: auth.user.id, event_type: 'email_failed', note: 'Reporter receipt failed.', details: { email_type: 'reporter-receipt' } })
    console.error('bug report receipt email failed', error)
  }
  return json({ report: { id: reportId, reportNumber: report.report_number, status: 'reported' }, warnings: deliveryWarnings }, 201)
}

async function createAutomaticReport(request: Request, auth: Authenticated): Promise<Response> {
  const input = objectValue(await request.json())
  const context = objectValue(input.context)
  const origin = input.origin === 'backend' ? 'backend' : 'frontend'
  const source = `automatic-${origin}`
  const code = text(input.code, 80) || 'CXE-UNK-001'
  const reference = text(input.reference, 100) || 'CX-AUTO'
  const safeMessage = text(input.safeMessage, 1000) || 'Something went wrong.'
  const technicalMessage = text(input.technicalMessage, 5000) || safeMessage
  const route = text(context.route, 1000) || '/'
  const component = optionalText(objectValue(context.extra).component_stack, 200)
    || optionalText(context.component, 200)
  const fingerprint = createHash('sha256').update([
    source,
    code,
    route.split('?')[0],
    stableComponentFingerprint(component),
    automaticFingerprintPart(technicalMessage),
  ].join('|')).digest('hex')
  const requestedOrg = text(input.organisationId, 50)
  const staff = STAFF_ROLES.has(auth.profile.role || '')
  const organisationId = staff && UUID_PATTERN.test(requestedOrg)
    ? requestedOrg
    : auth.profile.org_id
  const now = new Date().toISOString()
  const reporterName = auth.profile.full_name || auth.profile.email || auth.user.email || 'CultureXe user'
  const reporterEmail = (auth.profile.email || auth.user.email || 'unknown@culturexe.invalid').toLowerCase()
  const severity = code === 'CXE-FE-001'
    ? 'blocking'
    : 'warning'
  const errorType = origin === 'backend'
    ? code === 'CXE-NET-001'
      ? 'Network error'
      : 'Backend error'
    : code === 'CXE-FE-001'
      ? 'Frontend crash'
      : code === 'CXE-FE-002'
        ? 'Frontend bug'
        : 'Frontend error'
  const summary = `${errorType} · ${code}`.slice(0, 200)
  const diagnostics = {
    reference,
    safe_message: safeMessage,
    technical_message: technicalMessage,
    error_name: optionalText(input.name, 160),
    stack: optionalText(input.stack, 12000),
    client: objectValue(context.extra),
  }

  type ExistingAutomaticReport = {
    id: string
    report_number: number
    status: string
    occurrence_count: number | null
    archived_at: string | null
  }

  const recordOccurrence = async (report: ExistingAutomaticReport): Promise<Response> => {
    const wasClosed = ['resolved', 'closed'].includes(String(report.status))
    const wasArchived = Boolean(report.archived_at)
    const occurrenceCount = Number(report.occurrence_count || 1) + 1
    const updated = await auth.admin.from('bug_reports').update({
      occurrence_count: occurrenceCount,
      last_seen_at: now,
      occurred_at: now,
      updated_at: now,
      archived_at: null,
      archived_by: null,
      description: technicalMessage,
      status_code: code,
      diagnostic_context: diagnostics,
      ...(wasClosed ? {
        status: 'reported', status_changed_at: now, status_changed_by: null,
        resolved_at: null, closed_at: null,
      } : {}),
    }).eq('id', report.id)
    if (updated.error) throw updated.error
    await addEvent(auth.admin, report.id, {
      actor_id: auth.user.id,
      event_type: 'automatic_occurrence',
      new_status: wasClosed ? 'reported' : report.status,
      details: {
        source,
        reference,
        occurrence_count: occurrenceCount,
        restored_from_archive: wasArchived,
      },
    })
    return json({ report: { id: report.id, reportNumber: report.report_number, repeated: true } }, 202)
  }

  const existing = await auth.admin
    .from('bug_reports')
    .select('id,report_number,status,occurrence_count,archived_at')
    .eq('source', source)
    .eq('fingerprint', fingerprint)
    .maybeSingle()
  if (existing.error) throw existing.error

  if (existing.data) return recordOccurrence(existing.data as ExistingAutomaticReport)

  const inserted = await auth.admin.from('bug_reports').insert({
    organisation_id: organisationId || null,
    reporter_id: auth.user.id,
    reporter_name: reporterName,
    reporter_email: reporterEmail,
    reporter_role: auth.profile.role,
    category: 'functionality',
    severity,
    source,
    summary,
    description: technicalMessage,
    url: text(context.url, 2000) || route.split('?')[0],
    route,
    page_title: optionalText(context.page_title, 300),
    component,
    status_code: code,
    browser_name: optionalText(context.browser_name, 100),
    browser_version: optionalText(context.browser_version, 80),
    os_name: optionalText(context.os_name, 100),
    device_type: ['desktop', 'tablet', 'mobile'].includes(String(context.device_type)) ? context.device_type : 'unknown',
    app_version: optionalText(context.app_version, 200),
    user_agent: optionalText(context.user_agent, 1200),
    viewport: objectValue(context.viewport),
    target: {},
    diagnostic_context: diagnostics,
    fingerprint,
    occurrence_count: 1,
    first_seen_at: now,
    last_seen_at: now,
    occurred_at: now,
  }).select('id,report_number').single()

  if (inserted.error) {
    // A concurrent identical occurrence may win the unique fingerprint race.
    // Record this occurrence against the winning row so it cannot be lost or
    // remain archived merely because two clients reported it simultaneously.
    if (inserted.error.code === '23505') {
      const concurrent = await auth.admin
        .from('bug_reports')
        .select('id,report_number,status,occurrence_count,archived_at')
        .eq('source', source)
        .eq('fingerprint', fingerprint)
        .maybeSingle()
      if (concurrent.error) throw concurrent.error
      if (concurrent.data) return recordOccurrence(concurrent.data as ExistingAutomaticReport)
    }
    throw inserted.error
  }
  await addEvent(auth.admin, String(inserted.data.id), {
    actor_id: auth.user.id,
    event_type: 'reported',
    new_status: 'reported',
    details: { source, reference, automatic: true },
  })
  return json({ report: { id: inserted.data.id, reportNumber: inserted.data.report_number, repeated: false } }, 201)
}

async function listReports(request: Request, auth: Authenticated): Promise<Response> {
  const scope = new URL(request.url).searchParams.get('scope')
  const staff = STAFF_ROLES.has(auth.profile.role || '')
  if (!staff && scope !== 'mine') return json({ error: 'Staff access is required.' }, 403)
  let query = auth.admin
    .from('bug_reports')
    .select('*, organisations(name), bug_report_attachments(id,original_name,content_type,size_bytes,storage_path,created_at)')
    .order('created_at', { ascending: false })
    .limit(250)
  if (scope === 'mine') {
    query = query
      .eq('reporter_id', auth.user.id)
      .in('source', ['button', 'context-menu'])
  }
  const result = await query
  if (result.error) throw result.error
  const reports = await Promise.all((result.data || []).map((report) =>
    withSignedAttachments(auth.admin, report)))
  return json({ reports })
}

async function updateReport(request: Request, auth: Authenticated): Promise<Response> {
  if (!STAFF_ROLES.has(auth.profile.role || '')) return json({ error: 'Staff access is required.' }, 403)
  const input = objectValue(await request.json())
  const id = text(input.id, 50)
  const action = text(input.action, 30)
  if (!UUID_PATTERN.test(id)) return json({ error: 'Select a valid issue report.' }, 400)
  if (action === 'archive' || action === 'restore') {
    const currentResult = await auth.admin.from('bug_reports').select('id,archived_at').eq('id', id).maybeSingle()
    if (currentResult.error) throw currentResult.error
    if (!currentResult.data) return json({ error: 'The issue report could not be found.' }, 404)
    const archived = action === 'archive'
    const alreadyMatches = archived === Boolean(currentResult.data.archived_at)
    const updated = await auth.admin.from('bug_reports').update({
      archived_at: archived ? new Date().toISOString() : null,
      archived_by: archived ? auth.user.id : null,
      updated_at: new Date().toISOString(),
    }).eq('id', id).select('*, organisations(name), bug_report_attachments(id,original_name,content_type,size_bytes,storage_path,created_at)').single()
    if (updated.error) throw updated.error
    if (!alreadyMatches) {
      await addEvent(auth.admin, id, {
        actor_id: auth.user.id,
        event_type: archived ? 'archived' : 'restored',
        details: { archived },
      })
    }
    return json({ report: await withSignedAttachments(auth.admin, updated.data) })
  }
  const status = text(input.status, 30) as BugStatus
  const supportNote = optionalText(input.supportNote, 5000)
  const duplicateOf = optionalText(input.duplicateOf, 50)
  if (!STATUSES.has(status)) return json({ error: 'Select a valid report and status.' }, 400)
  if (status === 'duplicate' && (!duplicateOf || !UUID_PATTERN.test(duplicateOf) || duplicateOf === id)) return json({ error: 'Select the original report for this duplicate.' }, 400)
  const currentResult = await auth.admin.from('bug_reports').select('*').eq('id', id).maybeSingle()
  if (currentResult.error) throw currentResult.error
  if (!currentResult.data) return json({ error: 'The issue report could not be found.' }, 404)
  const current = currentResult.data as Record<string, unknown>
  const now = new Date().toISOString()
  const changed = current.status !== status
  const values: Record<string, unknown> = { status, support_note: supportNote, duplicate_of: status === 'duplicate' ? duplicateOf : null, updated_at: now }
  if (changed) { values.status_changed_at = now; values.status_changed_by = auth.user.id }
  if (status === 'resolved') values.resolved_at = now
  if (status === 'closed') values.closed_at = now
  const updated = await auth.admin.from('bug_reports').update(values).eq('id', id).select('*, organisations(name), bug_report_attachments(id,original_name,content_type,size_bytes,storage_path,created_at)').single()
  if (updated.error) throw updated.error
  const responseReport = await withSignedAttachments(auth.admin, updated.data)
  if (changed) {
    await addEvent(auth.admin, id, { actor_id: auth.user.id, event_type: 'status_changed', previous_status: current.status, new_status: status, note: supportNote, details: { duplicate_of: status === 'duplicate' ? duplicateOf : null } })
    let duplicateNumber: string | null = null
    if (status === 'duplicate' && duplicateOf) {
      const duplicate = await auth.admin.from('bug_reports').select('report_number').eq('id', duplicateOf).maybeSingle()
      duplicateNumber = duplicate.data?.report_number ? String(duplicate.data.report_number) : null
    }
    const automatic = String(current.source).startsWith('automatic-')
    if (!automatic) try {
      const messageId = await sendBugStatusEmail({ to: String(current.reporter_email), reportId: id, reportNumber: String(current.report_number), model: { recipient_name: current.reporter_name, report_number: String(current.report_number), status_label: statusLabel(status), status_message: statusMessage(status), summary: current.summary, resolution_note: supportNote || null, duplicate_report_number: duplicateNumber, updated_at: formatDate(now), support_email: env('SUPPORT_EMAIL') || 'support@culturexe.com' } })
      await auth.admin.from('bug_reports').update({ status_email_message_id: messageId, status_email_sent_at: now }).eq('id', id)
      await addEvent(auth.admin, id, { actor_id: auth.user.id, event_type: 'email_sent', note: `${statusLabel(status)} status email sent.`, email_message_id: messageId, details: { email_type: 'status-update', status } })
    } catch (error) {
      await addEvent(auth.admin, id, { actor_id: auth.user.id, event_type: 'email_failed', note: `${statusLabel(status)} status email failed.`, details: { email_type: 'status-update', status } })
      console.error('bug report status email failed', error)
      return json({ report: responseReport, warning: 'The status was saved, but the reporter email is delayed.' })
    }
  } else if (supportNote !== current.support_note) {
    await addEvent(auth.admin, id, { actor_id: auth.user.id, event_type: 'note_added', new_status: status, note: supportNote })
  }
  return json({ report: responseReport })
}

async function route(request: Request): Promise<Response> {
  try {
    const authenticated = await authenticate(request)
    if (authenticated instanceof Response) return authenticated
    if (request.method === 'POST') {
      const contentType = request.headers.get('content-type') || ''
      if (contentType.includes('application/json')) return await createAutomaticReport(request, authenticated)
      return await createReport(request, authenticated)
    }
    if (request.method === 'GET') return await listReports(request, authenticated)
    if (request.method === 'PATCH') return await updateReport(request, authenticated)
    return json({ error: 'Method not allowed.' }, 405)
  } catch (error) {
    console.error('bug reports API error', error)
    return json({ error: error instanceof Error ? error.message : 'Unexpected server error.' }, 500)
  }
}

export default { fetch: route }
