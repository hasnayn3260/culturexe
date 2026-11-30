import type { SupabaseClient } from '@supabase/supabase-js'

export type SurveyEmailType = 'invitation' | 'reminder' | 'receipt'

type SurveyEmailMessageInput = {
  messageId: string
  organisationId: string
  surveyId: string
  respondentId: string
  emailType: SurveyEmailType
  tag: string
  messageStream: string
  acceptedAt?: string
}

export async function recordSurveyEmailMessage(
  admin: SupabaseClient,
  input: SurveyEmailMessageInput,
): Promise<void> {
  const { error } = await admin.rpc('record_survey_email_message', {
    p_postmark_message_id: input.messageId,
    p_organisation_id: input.organisationId,
    p_survey_id: input.surveyId,
    p_respondent_id: input.respondentId,
    p_email_type: input.emailType,
    p_tag: input.tag,
    p_message_stream: input.messageStream,
    p_accepted_at: input.acceptedAt || new Date().toISOString(),
  })

  if (error) throw error
}

/**
 * Postmark has already accepted the email when this runs. Analytics must never
 * turn that successful send into a reported failure that causes a duplicate
 * retry. A later Postmark webhook can repair a missing message row from the
 * metadata embedded in the email.
 */
export async function tryRecordSurveyEmailMessage(
  admin: SupabaseClient,
  input: SurveyEmailMessageInput,
): Promise<boolean> {
  try {
    await recordSurveyEmailMessage(admin, input)
    return true
  } catch (error) {
    console.error('Survey email analytics message could not be recorded', {
      messageId: input.messageId,
      surveyId: input.surveyId,
      respondentId: input.respondentId,
      emailType: input.emailType,
      error,
    })
    return false
  }
}
