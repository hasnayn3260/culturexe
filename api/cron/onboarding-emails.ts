import { timingSafeEqual } from 'node:crypto'

import { createClient } from '@supabase/supabase-js'

import { normaliseApiPayload } from '../errors.js'
import { processTemporaryAccessEmailQueue } from '../users/onboardingEmailQueue.js'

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

function secureEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
}

function createAdminClient() {
  const supabaseUrl = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
  const serviceKey = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      'Server configuration is missing SUPABASE_URL and SUPABASE_SECRET_KEY.',
    )
  }

  return createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function route(request: Request): Promise<Response> {
  if (request.method !== 'GET') {
    return json({ error: 'Method not allowed.' }, 405)
  }

  const cronSecret = env('CRON_SECRET')
  if (!cronSecret) {
    console.error('CRON_SECRET is not configured.')
    return json({ error: 'Cron configuration is incomplete.' }, 503)
  }

  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token || !secureEqual(token.trim(), cronSecret)) {
    return json({ error: 'Unauthorized.' }, 401)
  }

  try {
    const result = await processTemporaryAccessEmailQueue(createAdminClient(), 25)
    return json(result)
  } catch (error) {
    console.error('onboarding email queue cron error', error)
    return json({ error: 'The onboarding email queue could not be processed.' }, 500)
  }
}

export default {
  fetch: route,
}
