import supabase from '@/lib/supabaseClient'

export type TemporaryAccessState =
  | { state: 'ready'; expiresAt: string }
  | { state: 'complete' | 'queued' | 'expired' | 'email_needed' | 'sign_in_again' | 'unavailable' | 'finishing' }

async function request(action: 'status' | 'resend' | 'complete', password?: string) {
  const { data: { session }, error } = await supabase.auth.getSession()
  if (error || !session) throw new Error('Sign in again to continue password setup.')

  const response = await fetch('/api/users/onboarding', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ action, password }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload) {
    throw new Error(payload?.message || payload?.error || 'Password setup is temporarily unavailable.')
  }
  return payload
}

export async function readTemporaryAccess(): Promise<TemporaryAccessState> {
  return request('status')
}

export async function resendTemporaryAccess(): Promise<TemporaryAccessState> {
  return request('resend')
}

export async function saveTemporaryAccessPassword(password: string): Promise<void> {
  await request('complete', password)
}
