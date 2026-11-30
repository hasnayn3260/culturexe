import { createHash, timingSafeEqual } from 'node:crypto'

import { createClient } from '@supabase/supabase-js'

import {
  recordSurveyEmailMessage,
  type SurveyEmailType,
} from '../email/engagement.js'

type PostmarkPayload = Record<string, unknown> & {
  RecordType?: unknown
  MessageID?: unknown
  MessageStream?: unknown
  Tag?: unknown
  Metadata?: unknown
}

type NormalisedPostmarkEvent = {
  eventType:
    | 'delivery'
    | 'open'
    | 'click'
    | 'bounce'
    | 'spam_complaint'
    | 'subscription_change'
  occurredAt: string
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function env(name: string): string | undefined {
  const runtime = globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> }
  }
  return runtime.process?.env?.[name]
}

function createAdminClient() {
  const supabaseUrl = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
  const serviceKey = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Server database configuration is incomplete.')
  }
  return createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function secureEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

function metadata(payload: PostmarkPayload): Record<string, unknown> {
  return payload.Metadata && typeof payload.Metadata === 'object' && !Array.isArray(payload.Metadata)
    ? payload.Metadata as Record<string, unknown>
    : {}
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function surveyEmailType(value: unknown): SurveyEmailType | null {
  switch (clean(value).toLowerCase()) {
    case 'survey-invitation': return 'invitation'
    case 'survey-reminder': return 'reminder'
    case 'survey-receipt': return 'receipt'
    default: return null
  }
}

function eventTimestamp(payload: PostmarkPayload, fields: string[]): string | null {
  for (const field of fields) {
    const value = clean(payload[field])
    if (value && Number.isFinite(Date.parse(value))) return new Date(value).toISOString()
  }
  return null
}

export function normalisePostmarkEvent(
  payload: PostmarkPayload,
): NormalisedPostmarkEvent | null {
  switch (clean(payload.RecordType).toLowerCase()) {
    case 'delivery': {
      const occurredAt = eventTimestamp(payload, ['DeliveredAt'])
      return occurredAt ? { eventType: 'delivery', occurredAt } : null
    }
    case 'open': {
      const occurredAt = eventTimestamp(payload, ['ReceivedAt'])
      return occurredAt ? { eventType: 'open', occurredAt } : null
    }
    case 'click': {
      const occurredAt = eventTimestamp(payload, ['ReceivedAt'])
      return occurredAt ? { eventType: 'click', occurredAt } : null
    }
    case 'bounce': {
      const occurredAt = eventTimestamp(payload, ['BouncedAt', 'ReceivedAt'])
      return occurredAt ? { eventType: 'bounce', occurredAt } : null
    }
    case 'spamcomplaint': {
      const occurredAt = eventTimestamp(payload, ['BouncedAt', 'ReceivedAt'])
      return occurredAt ? { eventType: 'spam_complaint', occurredAt } : null
    }
    case 'subscriptionchange': {
      const occurredAt = eventTimestamp(payload, ['ChangedAt', 'ReceivedAt'])
      return occurredAt ? { eventType: 'subscription_change', occurredAt } : null
    }
    default:
      return null
  }
}

function safeDetails(
  payload: PostmarkPayload,
  event: NormalisedPostmarkEvent,
): Record<string, string | number | boolean> {
  const details: Record<string, string | number | boolean> = {}
  const messageStream = clean(payload.MessageStream)
  const tag = clean(payload.Tag)
  if (messageStream) details.message_stream = messageStream
  if (tag) details.tag = tag

  const platform = clean(payload.Platform)
  const client = objectValue(payload.Client)
  const operatingSystem = objectValue(payload.OS)
  const geo = objectValue(payload.Geo)
  const clientFamily = clean(client.Family)
  const clientCompany = clean(client.Company)
  const osFamily = clean(operatingSystem.Family)
  const osCompany = clean(operatingSystem.Company)
  const countryCode = clean(geo.CountryISOCode)
  const country = clean(geo.Country)
  const regionCode = clean(geo.RegionISOCode)
  const region = clean(geo.Region)

  if (platform) details.platform = platform.slice(0, 40)
  if (clientFamily) details.client_family = clientFamily.slice(0, 80)
  if (clientCompany) details.client_company = clientCompany.slice(0, 80)
  if (osFamily) details.os_family = osFamily.slice(0, 80)
  if (osCompany) details.os_company = osCompany.slice(0, 80)
  if (countryCode) details.country_code = countryCode.slice(0, 8)
  if (country) details.country = country.slice(0, 80)
  if (regionCode) details.region_code = regionCode.slice(0, 16)
  if (region) details.region = region.slice(0, 100)

  if (event.eventType === 'open' && typeof payload.FirstOpen === 'boolean') {
    details.first_open = payload.FirstOpen
  }
  if (event.eventType === 'click') {
    const clickLocation = clean(payload.ClickLocation)
    if (clickLocation) details.click_location = clickLocation.slice(0, 40)
  }
  if (event.eventType === 'bounce') {
    const bounceType = clean(payload.Type)
    const bounceName = clean(payload.Name)
    const bounceTypeCode = Number(payload.TypeCode)
    if (bounceType) details.bounce_type = bounceType.slice(0, 80)
    if (bounceName) details.bounce_name = bounceName.slice(0, 120)
    if (Number.isFinite(bounceTypeCode)) details.bounce_type_code = bounceTypeCode
    if (typeof payload.Inactive === 'boolean') details.inactive = payload.Inactive
  }
  if (event.eventType === 'spam_complaint') {
    const complaintType = clean(payload.Type)
    const complaintName = clean(payload.Name)
    if (complaintType) details.complaint_type = complaintType.slice(0, 80)
    if (complaintName) details.complaint_name = complaintName.slice(0, 120)
  }
  if (event.eventType === 'subscription_change') {
    const suppressionReason = clean(payload.SuppressionReason)
    if (suppressionReason) details.suppression_reason = suppressionReason.slice(0, 120)
  }

  return details
}

function fallbackEventKey(
  payload: PostmarkPayload,
  messageId: string,
  event: NormalisedPostmarkEvent,
): string {
  // OriginalLink and Recipient help distinguish multiple events but are hashed
  // only; neither value is persisted in the analytics database.
  const seed = [
    messageId,
    event.eventType,
    event.occurredAt,
    clean(payload.ID),
    clean(payload.Recipient).toLowerCase(),
    clean(payload.OriginalLink),
    String(payload.FirstOpen ?? ''),
  ].join('|')
  return `sha256:${createHash('sha256').update(seed).digest('hex')}`
}

async function route(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  const expectedSecret = env('POSTMARK_WEBHOOK_SECRET')
  if (!expectedSecret) {
    console.error('POSTMARK_WEBHOOK_SECRET is not configured.')
    return json({ error: 'Webhook configuration is incomplete.' }, 503)
  }

  const providedSecret = request.headers.get('x-webhook-secret') || ''
  if (!providedSecret || !secureEqual(providedSecret, expectedSecret)) {
    return json({ error: 'Unauthorized.' }, 401)
  }

  let payload: PostmarkPayload
  try {
    payload = await request.json() as PostmarkPayload
  } catch {
    return json({ error: 'Request body must be valid JSON.' }, 400)
  }

  const event = normalisePostmarkEvent(payload)
  if (!event) {
    // Returning 200 for unsupported Postmark event types keeps mixed webhook
    // configurations and Postmark verification probes safe and retry-free.
    return json({ skipped: 'Unsupported or incomplete event.' })
  }

  const eventMetadata = metadata(payload)
  const emailType = surveyEmailType(eventMetadata.email_type)
  if (!emailType) return json({ skipped: 'Not a survey email event.' })

  const messageId = clean(payload.MessageID)
  const organisationId = clean(eventMetadata.organisation_id)
  const surveyId = clean(eventMetadata.survey_id)
  const respondentId = clean(eventMetadata.respondent_id)
  if (
    !messageId ||
    !UUID_PATTERN.test(organisationId) ||
    !UUID_PATTERN.test(surveyId) ||
    !UUID_PATTERN.test(respondentId)
  ) {
    console.error('Postmark survey webhook metadata is incomplete', {
      messageId,
      recordType: payload.RecordType,
    })
    return json({ error: 'Survey email metadata is incomplete.' }, 400)
  }

  const admin = createAdminClient()
  try {
    // This also repairs sends that Postmark accepted but whose immediate ledger
    // write was interrupted after delivery.
    await recordSurveyEmailMessage(admin, {
      messageId,
      organisationId,
      surveyId,
      respondentId,
      emailType,
      tag: clean(payload.Tag),
      messageStream: clean(payload.MessageStream),
      acceptedAt: event.occurredAt,
    })

    const traceId = clean(request.headers.get('x-pm-webhook-trace-id'))
    const eventKey = traceId
      ? `postmark:${traceId}`
      : fallbackEventKey(payload, messageId, event)
    const { data, error } = await admin.rpc('record_survey_email_event', {
      p_event_key: eventKey,
      p_postmark_message_id: messageId,
      p_event_type: event.eventType,
      p_occurred_at: event.occurredAt,
      p_details: safeDetails(payload, event),
    })
    if (error) throw error

    return json({ processed: Boolean(data), duplicate: data === false })
  } catch (error) {
    console.error('Postmark survey engagement webhook failed', {
      messageId,
      recordType: payload.RecordType,
      error,
    })
    // Postmark retries non-2xx webhook responses.
    return json({ error: 'The webhook event could not be recorded.' }, 500)
  }
}

export default { fetch: route }
