export type PostmarkEmailCategory =
  | 'accounts'
  | 'notifications'
  | 'surveys'
  | 'reminders'
  | 'support'

type PostmarkTrackingMode = 'None' | 'HtmlAndText'

type PostmarkCategoryConfig = {
  fromEnv: string
  streamEnv: string
  defaultStream: string
  trackOpens: boolean
  trackLinks: PostmarkTrackingMode
}

export type TemporaryAccessTemplateModel = {
  organisation_name: string
  organisation_logo_url: string
  organisation_banner_url: string
  recipient_name: string
  username: string
  temporary_password: string
  invite_url: string
  support_email: string
}

export type SurveyInvitationTemplateModel = {
  organisation_name: string
  survey_title: string
  organisation_logo_url: string
  organisation_banner_url: string
  recipient_name: string
  opening_date: string
  closing_date: string
  survey_url: string
  support_email: string
}

export type SurveyReminderTemplateModel = {
  survey_title: string
  closing_date: string
  organisation_logo_url: string
  organisation_name: string
  organisation_banner_url: string
  recipient_name: string
  survey_url: string
  support_email: string
}

export type SurveyReceiptTemplateModel = {
  survey_title: string
  organisation_logo_url: string
  organisation_name: string
  organisation_banner_url: string
  recipient_name: string
  submitted_at: string
  support_email: string
}

type SendPostmarkTemplateEmailInput = {
  category: PostmarkEmailCategory
  to: string
  templateAlias: string
  model: object
  tag?: string
  metadata?: Record<string, string>
  replyTo?: string
  attachments?: PostmarkAttachment[]
}

export type PostmarkAttachment = {
  Name: string
  Content: string
  ContentType: string
}

type SendPostmarkEmailInput = {
  category: PostmarkEmailCategory
  to: string
  subject: string
  htmlBody: string
  textBody: string
  tag?: string
  metadata?: Record<string, string>
  replyTo?: string
  attachments?: PostmarkAttachment[]
}

type SendTemporaryAccessEmailInput = {
  to: string
  model: TemporaryAccessTemplateModel
}

export type ClientEmailMfaTemplateModel = {
  recipient_name: string
  verification_code: string
  expires_in_minutes: number
  support_email: string
}

type SendSurveyInvitationEmailInput = {
  to: string
  model: SurveyInvitationTemplateModel
  organisationId: string
  surveyId: string
  respondentId: string
}

type SendSurveyReminderEmailInput = {
  to: string
  model: SurveyReminderTemplateModel
  organisationId: string
  surveyId: string
  respondentId: string
}

type SendSurveyReceiptEmailInput = {
  to: string
  model: SurveyReceiptTemplateModel
  organisationId: string
  surveyId: string
  respondentId: string
  responseId: string
}

type PostmarkTemplateResponse = {
  ErrorCode?: number
  Message?: string
  MessageID?: string
}

export class PostmarkApiError extends Error {
  readonly status: number
  readonly errorCode?: number

  constructor(message: string, status: number, errorCode?: number) {
    super(message)
    this.name = 'PostmarkApiError'
    this.status = status
    this.errorCode = errorCode
  }
}

const POSTMARK_ALLOWANCE_PATTERN = /(?:credit|allowance|quota|monthly\s+limit|sending\s+limit|email\s+limit|allowed\s+(?:email\s+)?(?:volume|limit)|maximum\s+(?:number|volume)|exceeded[^.]{0,80}(?:email|message)[^.]{0,40}(?:limit|volume)|upgrade\s+(?:your\s+)?plan)/i

export function isPostmarkAllowanceError(error: unknown): boolean {
  if (error instanceof PostmarkApiError && error.status === 429) return true
  return error instanceof Error && POSTMARK_ALLOWANCE_PATTERN.test(error.message)
}

const CATEGORY_CONFIG: Record<PostmarkEmailCategory, PostmarkCategoryConfig> = {
  accounts: {
    fromEnv: 'POSTMARK_FROM_ACCOUNTS',
    streamEnv: 'POSTMARK_STREAM_ACCOUNTS',
    defaultStream: 'auth',
    trackOpens: false,
    trackLinks: 'None',
  },
  notifications: {
    fromEnv: 'POSTMARK_FROM_NOTIFICATIONS',
    streamEnv: 'POSTMARK_STREAM_NOTIFICATIONS',
    defaultStream: 'outbound',
    trackOpens: false,
    trackLinks: 'None',
  },
  surveys: {
    fromEnv: 'POSTMARK_FROM_SURVEYS',
    streamEnv: 'POSTMARK_STREAM_SURVEYS',
    defaultStream: 'outbound',
    trackOpens: true,
    trackLinks: 'HtmlAndText',
  },
  reminders: {
    fromEnv: 'POSTMARK_FROM_REMINDERS',
    streamEnv: 'POSTMARK_STREAM_REMINDERS',
    defaultStream: 'outbound',
    trackOpens: true,
    trackLinks: 'HtmlAndText',
  },
  support: {
    fromEnv: 'POSTMARK_FROM_SUPPORT',
    streamEnv: 'POSTMARK_STREAM_SUPPORT',
    defaultStream: 'outbound',
    trackOpens: false,
    trackLinks: 'None',
  },
}

function env(name: string): string | undefined {
  const runtime = globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> }
  }

  return runtime.process?.env?.[name]
}

export async function sendPostmarkTemplateEmail({
  category,
  to,
  templateAlias,
  model,
  tag = category,
  metadata = {},
  replyTo,
  attachments = [],
}: SendPostmarkTemplateEmailInput): Promise<string> {
  const serverToken = env('POSTMARK_SERVER_TOKEN')
  const config = CATEGORY_CONFIG[category]
  const from = env(config.fromEnv) || (category === 'support'
    ? env('SUPPORT_EMAIL') || 'support@culturexe.com'
    : undefined)
  const messageStream = env(config.streamEnv) || config.defaultStream
  const resolvedReplyTo = replyTo || env('POSTMARK_REPLY_TO')

  if (!serverToken || !from) {
    throw new Error(
      `Postmark configuration is missing POSTMARK_SERVER_TOKEN or ${config.fromEnv}.`,
    )
  }

  const response = await fetch('https://api.postmarkapp.com/email/withTemplate', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Postmark-Server-Token': serverToken,
    },
    body: JSON.stringify({
      From: from,
      To: to,
      ...(resolvedReplyTo ? { ReplyTo: resolvedReplyTo } : {}),
      TemplateAlias: templateAlias,
      TemplateModel: model,
      MessageStream: messageStream,
      Tag: tag,
      TrackOpens: config.trackOpens,
      TrackLinks: config.trackLinks,
      Metadata: {
        email_category: category,
        ...metadata,
      },
      ...(attachments.length ? { Attachments: attachments } : {}),
    }),
  })

  const body = await response.json().catch(() => null) as PostmarkTemplateResponse | null
  if (!response.ok || body?.ErrorCode) {
    throw new PostmarkApiError(
      body?.Message || `Postmark could not send the ${category} email.`,
      response.status,
      body?.ErrorCode,
    )
  }
  if (!body?.MessageID) {
    throw new Error('Postmark accepted the request without returning a message ID.')
  }

  return body.MessageID
}

export async function sendPostmarkEmail({
  category,
  to,
  subject,
  htmlBody,
  textBody,
  tag = category,
  metadata = {},
  replyTo,
  attachments = [],
}: SendPostmarkEmailInput): Promise<string> {
  const serverToken = env('POSTMARK_SERVER_TOKEN')
  const config = CATEGORY_CONFIG[category]
  const from = env(config.fromEnv) || (category === 'support'
    ? env('SUPPORT_EMAIL') || 'support@culturexe.com'
    : undefined)
  const messageStream = env(config.streamEnv) || config.defaultStream
  const resolvedReplyTo = replyTo || env('POSTMARK_REPLY_TO')

  if (!serverToken || !from) {
    throw new Error(`Postmark configuration is missing POSTMARK_SERVER_TOKEN or ${config.fromEnv}.`)
  }

  const response = await fetch('https://api.postmarkapp.com/email', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Postmark-Server-Token': serverToken,
    },
    body: JSON.stringify({
      From: from,
      To: to,
      Subject: subject,
      HtmlBody: htmlBody,
      TextBody: textBody,
      MessageStream: messageStream,
      Tag: tag,
      TrackOpens: config.trackOpens,
      TrackLinks: config.trackLinks,
      Metadata: { email_category: category, ...metadata },
      ...(resolvedReplyTo ? { ReplyTo: resolvedReplyTo } : {}),
      ...(attachments.length ? { Attachments: attachments } : {}),
    }),
  })

  const body = await response.json().catch(() => null) as PostmarkTemplateResponse | null
  if (!response.ok || body?.ErrorCode) {
    throw new PostmarkApiError(
      body?.Message || `Postmark could not send the ${category} email.`,
      response.status,
      body?.ErrorCode,
    )
  }
  if (!body?.MessageID) throw new Error('Postmark accepted the request without returning a message ID.')
  return body.MessageID
}

export function sendBugReceiptEmail(input: {
  to: string
  model: object
  reportId: string
  reportNumber: string
}): Promise<string> {
  return sendPostmarkTemplateEmail({
    category: 'support',
    to: input.to,
    templateAlias: env('POSTMARK_BUG_RECEIPT_TEMPLATE_ALIAS') || 'bug-report-receipt',
    model: input.model,
    tag: 'bug-report-receipt',
    metadata: { email_type: 'bug-report-receipt', report_id: input.reportId, report_number: input.reportNumber },
  })
}

export function sendBugStatusEmail(input: {
  to: string
  model: object
  reportId: string
  reportNumber: string
}): Promise<string> {
  return sendPostmarkTemplateEmail({
    category: 'support',
    to: input.to,
    templateAlias: env('POSTMARK_BUG_STATUS_TEMPLATE_ALIAS') || 'bug-report-status',
    model: input.model,
    tag: 'bug-report-status',
    metadata: { email_type: 'bug-report-status', report_id: input.reportId, report_number: input.reportNumber },
  })
}

export function sendFeatureRequestReceiptEmail(input: {
  to: string
  model: object
  requestId: string
  requestNumber: string
}): Promise<string> {
  return sendPostmarkTemplateEmail({
    category: 'support',
    to: input.to,
    templateAlias: env('POSTMARK_FEATURE_RECEIPT_TEMPLATE_ALIAS') || 'feature-request-receipt',
    model: input.model,
    tag: 'feature-request-receipt',
    metadata: {
      email_type: 'feature-request-receipt',
      request_id: input.requestId,
      request_number: input.requestNumber,
    },
  })
}

export function sendFeatureRequestStatusEmail(input: {
  to: string
  model: object
  requestId: string
  requestNumber: string
}): Promise<string> {
  return sendPostmarkTemplateEmail({
    category: 'support',
    to: input.to,
    templateAlias: env('POSTMARK_FEATURE_STATUS_TEMPLATE_ALIAS') || 'feature-request-status',
    model: input.model,
    tag: 'feature-request-status',
    metadata: {
      email_type: 'feature-request-status',
      request_id: input.requestId,
      request_number: input.requestNumber,
    },
  })
}

export function sendTemporaryAccessEmail({
  to,
  model,
}: SendTemporaryAccessEmailInput): Promise<string> {
  return sendPostmarkTemplateEmail({
    category: 'accounts',
    to,
    templateAlias: env('POSTMARK_TEMP_ACCESS_TEMPLATE_ALIAS') || 'tempaccess',
    model,
    tag: 'temporary-access',
    metadata: {
      email_type: 'temporary-access',
    },
  })
}

export type TemporaryAccessBounce = {
  messageId: string
  email: string
  bouncedAt: string
  reason: string
  inactive: boolean
}

export async function listTemporaryAccessHardBounces(messageId?: string): Promise<TemporaryAccessBounce[]> {
  const token = env('POSTMARK_SERVER_TOKEN')
  if (!token) throw new Error('Postmark is not configured.')
  const config = CATEGORY_CONFIG.accounts
  const params = new URLSearchParams({
    count: '500',
    offset: '0',
    type: 'HardBounce',
    tag: 'temporary-access',
    messagestream: env(config.streamEnv) || config.defaultStream,
  })
  if (messageId) params.set('messageID', messageId)

  const bounces: TemporaryAccessBounce[] = []
  const signal = AbortSignal.timeout(5000)
  for (let offset = 0; offset < 10000; offset += 500) {
    params.set('offset', String(offset))
    const response = await fetch(`https://api.postmarkapp.com/bounces?${params}`, {
      headers: { Accept: 'application/json', 'X-Postmark-Server-Token': token },
      signal,
    })
    if (!response.ok) throw new Error(`Postmark bounce lookup failed (HTTP ${response.status}).`)
    const page = await response.json() as { TotalCount?: number; Bounces?: Array<{
      MessageID?: string
      Email?: string
      BouncedAt?: string
      Description?: string
      Inactive?: boolean
    }> }
    if (!Array.isArray(page.Bounces) || typeof page.TotalCount !== 'number') {
      throw new Error('Postmark returned an invalid bounce response.')
    }
    for (const bounce of page.Bounces) {
      if (!bounce.MessageID || !bounce.Email || !bounce.BouncedAt) continue
      bounces.push({
        messageId: bounce.MessageID.toLowerCase(),
        email: bounce.Email,
        bouncedAt: bounce.BouncedAt,
        reason: bounce.Description?.trim().slice(0, 240) || 'The recipient server permanently rejected the message.',
        inactive: bounce.Inactive !== false,
      })
    }
    if (page.Bounces.length < 500 || offset + 500 >= page.TotalCount) break
  }
  return bounces
}

export function sendClientEmailMfaCodeEmail(input: {
  to: string
  model: ClientEmailMfaTemplateModel
  userId: string
  authSessionId: string
}): Promise<string> {
  return sendPostmarkTemplateEmail({
    category: 'accounts',
    to: input.to,
    templateAlias: env('POSTMARK_CLIENT_EMAIL_MFA_TEMPLATE_ALIAS') || 'client-email-mfa',
    model: input.model,
    tag: 'client-email-mfa',
    metadata: {
      email_type: 'client-email-mfa',
      user_id: input.userId,
      auth_session_id: input.authSessionId,
    },
  })
}

export function sendSurveyInvitationEmail({
  to,
  model,
  organisationId,
  surveyId,
  respondentId,
}: SendSurveyInvitationEmailInput): Promise<string> {
  return sendPostmarkTemplateEmail({
    category: 'surveys',
    to,
    templateAlias: env('POSTMARK_SURVEY_INVITATION_TEMPLATE_ALIAS') || 'survey',
    model,
    tag: 'survey-invitation',
    metadata: {
      email_type: 'survey-invitation',
      organisation_id: organisationId,
      survey_id: surveyId,
      respondent_id: respondentId,
    },
  })
}

export function sendSurveyReminderEmail({
  to,
  model,
  organisationId,
  surveyId,
  respondentId,
}: SendSurveyReminderEmailInput): Promise<string> {
  return sendPostmarkTemplateEmail({
    category: 'reminders',
    to,
    templateAlias: env('POSTMARK_SURVEY_REMINDER_TEMPLATE_ALIAS') || 'reminder',
    model,
    tag: 'survey-reminder',
    metadata: {
      email_type: 'survey-reminder',
      organisation_id: organisationId,
      survey_id: surveyId,
      respondent_id: respondentId,
    },
  })
}

export function sendSurveyReceiptEmail({
  to,
  model,
  organisationId,
  surveyId,
  respondentId,
  responseId,
}: SendSurveyReceiptEmailInput): Promise<string> {
  return sendPostmarkTemplateEmail({
    category: 'notifications',
    to,
    templateAlias: env('POSTMARK_SURVEY_RECEIPT_TEMPLATE_ALIAS') || 'receipt',
    model,
    tag: 'survey-receipt',
    metadata: {
      email_type: 'survey-receipt',
      organisation_id: organisationId,
      survey_id: surveyId,
      respondent_id: respondentId,
      response_id: responseId,
    },
  })
}
