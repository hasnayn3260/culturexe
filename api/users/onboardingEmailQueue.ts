import type { SupabaseClient } from '@supabase/supabase-js'

import {
  isPostmarkAllowanceError,
  sendTemporaryAccessEmail,
  type TemporaryAccessTemplateModel,
} from '../email/postmark.js'
import { describeError } from '../errors.js'
import { generateTemporaryPassword } from './temporaryPassword.js'

type QueueJob = {
  id: string
  user_id: string
  attempts: number
}

type ProfileRow = {
  id: string
  email: string | null
  full_name: string | null
  username: string | null
  org_id: string | null
  active: boolean | null
  must_change_password: boolean | null
  onboarding_completed_at: string | null
}

type OrganisationRow = {
  name: string
  logo_path: string | null
  banner_path: string | null
}

export type OnboardingQueueResult = {
  claimed: number
  sent: number
  deferred: number
  allowancePaused: boolean
}

function env(name: string): string | undefined {
  const runtime = globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> }
  }
  return runtime.process?.env?.[name]
}

function retryAt(attempts: number): string {
  const minutes = Math.min(24 * 60, Math.max(5, 2 ** Math.min(attempts, 10)))
  return new Date(Date.now() + minutes * 60_000).toISOString()
}

function allowanceRetryAt(): string {
  return new Date(Date.now() + 15 * 60_000).toISOString()
}

function safeError(error: unknown): string {
  return describeError(error, 'The email provider did not provide further details.').slice(0, 1_000)
}

async function templateModel(
  admin: SupabaseClient,
  profile: ProfileRow,
  temporaryPassword: string,
): Promise<{ to: string; model: TemporaryAccessTemplateModel }> {
  const authResult = profile.email
    ? null
    : await admin.auth.admin.getUserById(profile.id)
  const to = profile.email || authResult?.data.user?.email || ''
  if (!to) throw new Error('The queued user does not have an email address.')

  const siteUrl = (env('PUBLIC_SITE_URL') || env('SITE_URL') ||
    'https://www.culture-xe.com').replace(/\/$/, '')
  const supportEmail = env('SUPPORT_EMAIL') || 'support@stratxe.com'
  const base = {
    recipient_name: profile.full_name || to,
    username: profile.username || to,
    temporary_password: temporaryPassword,
    invite_url: `${siteUrl}/login`,
    support_email: supportEmail,
  }

  if (!profile.org_id) {
    return {
      to,
      model: {
        ...base,
        organisation_name: 'CultureXe',
        organisation_logo_url: env('CULTUREXE_LOGO_URL') || `${siteUrl}/aia_logo.svg`,
        organisation_banner_url: env('CULTUREXE_BANNER_URL') || '',
      },
    }
  }

  const { data, error } = await admin
    .from('organisations')
    .select('name, logo_path, banner_path')
    .eq('id', profile.org_id)
    .maybeSingle()
  if (error) throw error
  const organisation = data as OrganisationRow | null
  if (!organisation) throw new Error('The queued user organisation no longer exists.')
  if (!organisation.logo_path || !organisation.banner_path) {
    throw new Error('Upload the organisation logo and banner before sending access emails.')
  }

  return {
    to,
    model: {
      ...base,
      organisation_name: organisation.name,
      organisation_logo_url: admin.storage
        .from('Company Logos')
        .getPublicUrl(organisation.logo_path).data.publicUrl,
      organisation_banner_url: admin.storage
        .from('Company Banners')
        .getPublicUrl(organisation.banner_path).data.publicUrl,
    },
  }
}

export async function queueTemporaryAccessEmail(
  admin: SupabaseClient,
  userId: string,
): Promise<void> {
  const { error } = await admin
    .from('onboarding_email_queue')
    .upsert({
      user_id: userId,
      status: 'pending',
      attempts: 0,
      next_attempt_at: new Date().toISOString(),
      claimed_at: null,
      last_error_code: null,
      last_error_message: null,
      postmark_message_id: null,
      sent_at: null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
  if (error) throw error
}

export async function requeueBouncedAccessEmail(
  admin: SupabaseClient,
  userId: string,
  messageId: string,
): Promise<boolean> {
  const next = new Date().toISOString()
  const values = {
    user_id: userId,
    status: 'pending',
    attempts: 0,
    next_attempt_at: next,
    claimed_at: null,
    last_error_code: null,
    last_error_message: null,
    sent_at: null,
    updated_at: next,
  }
  const updated = await admin.from('onboarding_email_queue')
    .update(values)
    .eq('user_id', userId).eq('status', 'sent').eq('postmark_message_id', messageId)
    .select('id').maybeSingle()
  if (updated.error) throw updated.error
  if (updated.data) return true

  // Older access emails may predate the queue. An existing job must win any race.
  const inserted = await admin.from('onboarding_email_queue')
    .upsert(values, { onConflict: 'user_id', ignoreDuplicates: true })
    .select('id').maybeSingle()
  if (inserted.error) throw inserted.error
  return Boolean(inserted.data)
}

async function updateJobs(
  admin: SupabaseClient,
  ids: string[],
  values: Record<string, unknown>,
): Promise<void> {
  if (ids.length === 0) return
  const { error } = await admin
    .from('onboarding_email_queue')
    .update({ ...values, updated_at: new Date().toISOString() })
    .in('id', ids)
  if (error) throw error
}

export async function processTemporaryAccessEmailQueue(
  admin: SupabaseClient,
  limit = 25,
): Promise<OnboardingQueueResult> {
  const { data, error } = await admin.rpc('claim_onboarding_email_jobs', {
    p_limit: Math.min(100, Math.max(1, limit)),
  })
  if (error) throw error

  const jobs = (data || []) as QueueJob[]
  const result: OnboardingQueueResult = {
    claimed: jobs.length,
    sent: 0,
    deferred: 0,
    allowancePaused: false,
  }

  for (let index = 0; index < jobs.length; index += 1) {
    const job = jobs[index]
    try {
      const { data: profileData, error: profileError } = await admin
        .from('profiles')
        .select('id, email, full_name, username, org_id, active, must_change_password, onboarding_completed_at')
        .eq('id', job.user_id)
        .maybeSingle()
      if (profileError) throw profileError
      const profile = profileData as ProfileRow | null
      if (!profile) throw new Error('The queued user profile no longer exists.')
      if (profile.active === false || profile.must_change_password !== true || profile.onboarding_completed_at) {
        await updateJobs(admin, [job.id], {
          status: 'failed',
          claimed_at: null,
          last_error_code: 'ONBOARDING_EMAIL_INELIGIBLE',
          last_error_message: 'The account is disabled or no longer requires temporary access.',
        })
        result.deferred += 1
        continue
      }

      // A new password is issued for every delivery attempt, so the password in
      // the first successfully delivered email is always the active password.
      const temporaryPassword = generateTemporaryPassword()
      const { to, model } = await templateModel(admin, profile, temporaryPassword)
      const { error: passwordError } = await admin.auth.admin.updateUserById(
        job.user_id,
        { password: temporaryPassword },
      )
      if (passwordError) throw passwordError

      const issuedAt = new Date().toISOString()
      const messageId = await sendTemporaryAccessEmail({ to, model })
      const sentAt = new Date().toISOString()

      const { error: profileUpdateError } = await admin
        .from('profiles')
        .update({
          must_change_password: true,
          temporary_password_issued_at: issuedAt,
          onboarding_completed_at: null,
          onboarding_email_message_id: messageId,
          onboarding_email_sent_at: sentAt,
        })
        .eq('id', job.user_id)
      if (profileUpdateError) throw profileUpdateError

      await updateJobs(admin, [job.id], {
        status: 'sent',
        claimed_at: null,
        postmark_message_id: messageId,
        sent_at: sentAt,
        last_error_code: null,
        last_error_message: null,
      })
      result.sent += 1
    } catch (jobError) {
      if (isPostmarkAllowanceError(jobError)) {
        const remainingIds = jobs.slice(index).map(({ id }) => id)
        const { error: pauseError } = await admin
          .from('onboarding_email_queue')
          .update({
            status: 'paused',
            claimed_at: null,
            next_attempt_at: allowanceRetryAt(),
            last_error_code: 'POSTMARK_ALLOWANCE_EXHAUSTED',
            last_error_message: safeError(jobError),
            updated_at: new Date().toISOString(),
          })
          .in('status', ['pending', 'processing', 'paused'])
          .is('sent_at', null)
        if (pauseError) throw pauseError
        result.deferred += remainingIds.length
        result.allowancePaused = true
        break
      }

      await updateJobs(admin, [job.id], {
        status: 'pending',
        claimed_at: null,
        next_attempt_at: retryAt(job.attempts),
        last_error_code: 'ONBOARDING_EMAIL_RETRY',
        last_error_message: safeError(jobError),
      })
      result.deferred += 1
    }
  }

  return result
}
