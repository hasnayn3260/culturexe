import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { normaliseApiPayload } from '../errors.js'
import {
  googlePlacesMonthlyLimit,
  safeAutocompleteInput,
  safePlaceId,
  safeSessionToken,
} from './policy.js'

type Authenticated = {
  admin: SupabaseClient
  isSuperAdmin: boolean
}

type GoogleAutocompleteResponse = {
  suggestions?: Array<{
    placePrediction?: {
      placeId?: string
      text?: { text?: string }
      structuredFormat?: {
        mainText?: { text?: string }
        secondaryText?: { text?: string }
      }
    }
  }>
}

type GooglePlaceResponse = {
  formattedAddress?: string
  addressComponents?: Array<{
    longText?: string
    shortText?: string
    types?: string[]
  }>
}

function env(name: string): string | undefined {
  return (globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> }
  }).process?.env?.[name]
}

function json(data: unknown, status = 200): Response {
  return Response.json(normaliseApiPayload(data, status), {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

function adminClient(): SupabaseClient {
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
  const key = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Server configuration is incomplete.')

  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function authenticate(request: Request): Promise<Authenticated | Response> {
  const token = request.headers
    .get('authorization')
    ?.match(/^Bearer\s+(.+)$/i)?.[1]
    ?.trim()
  if (!token) return json({ error: 'Authentication required.' }, 401)

  const admin = adminClient()
  const { data: { user }, error } = await admin.auth.getUser(token)
  if (error || !user) {
    return json({ error: 'Your session is invalid or expired.' }, 401)
  }

  const profileResult = await admin
    .from('profiles')
    .select('role,active')
    .eq('id', user.id)
    .maybeSingle()
  if (profileResult.error) throw profileResult.error
  if (!profileResult.data?.role || profileResult.data.active === false) {
    return json({ error: 'An enabled profile is required.' }, 403)
  }

  return {
    admin,
    isSuperAdmin: ['superadmin', 'super_admin'].includes(profileResult.data.role),
  }
}

async function reserveRequest(admin: SupabaseClient): Promise<boolean> {
  const limit = googlePlacesMonthlyLimit(env('GOOGLE_PLACES_MONTHLY_LIMIT'))
  const { data, error } = await admin.rpc('reserve_google_places_request', {
    p_monthly_limit: limit,
  })
  if (error) throw error
  return data === true
}

async function googleJson(
  url: string,
  apiKey: string,
  options: RequestInit = {},
): Promise<unknown> {
  const response = await fetch(url, {
    ...options,
    headers: {
      'X-Goog-Api-Key': apiKey,
      ...(options.headers || {}),
    },
  })
  if (!response.ok) {
    const detail = await response.text()
    console.error('Google Places upstream error', response.status, detail.slice(0, 500))
    throw new Error(`Google Places request failed with HTTP ${response.status}.`)
  }

  return response.json()
}

async function autocomplete(
  body: Record<string, unknown>,
  auth: Authenticated,
): Promise<Response> {
  const input = safeAutocompleteInput(body.input)
  const sessionToken = safeSessionToken(body.sessionToken)
  if (input.length < 3 || !sessionToken) {
    return json({ error: 'Enter at least three address characters.' }, 400)
  }
  const apiKey = env('GOOGLE_MAPS_API_KEY')?.trim()
  if (!apiKey) {
    return json({
      error: 'Address search is temporarily unavailable. Enter the address manually.',
    }, 503)
  }
  if (!await reserveRequest(auth.admin)) {
    return json({
      error: 'Address search has reached its monthly usage limit. Enter the address manually.',
      code: 'CXE-RATE-001',
    }, 429)
  }

  const upstream = await googleJson(
    'https://places.googleapis.com/v1/places:autocomplete',
    apiKey,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input, sessionToken }),
    },
  ) as GoogleAutocompleteResponse

  const suggestions = (upstream.suggestions || []).flatMap((suggestion) => {
    const prediction = suggestion.placePrediction
    const placeId = safePlaceId(prediction?.placeId)
    const label = prediction?.text?.text?.trim() || ''
    if (!placeId || !label) return []
    return [{
      placeId,
      label,
      mainText: prediction?.structuredFormat?.mainText?.text?.trim() || label,
      secondaryText: prediction?.structuredFormat?.secondaryText?.text?.trim() || '',
    }]
  }).slice(0, 5)

  return json({ suggestions })
}

async function placeDetails(
  body: Record<string, unknown>,
  auth: Authenticated,
): Promise<Response> {
  const placeId = safePlaceId(body.placeId)
  const sessionToken = safeSessionToken(body.sessionToken)
  if (!placeId || !sessionToken) {
    return json({ error: 'The selected address is invalid. Try another result.' }, 400)
  }
  const apiKey = env('GOOGLE_MAPS_API_KEY')?.trim()
  if (!apiKey) {
    return json({
      error: 'Address search is temporarily unavailable. Enter the address manually.',
    }, 503)
  }
  if (!await reserveRequest(auth.admin)) {
    return json({
      error: 'Address search has reached its monthly usage limit. Enter the address manually.',
      code: 'CXE-RATE-001',
    }, 429)
  }

  const query = new URLSearchParams({ sessionToken })
  const upstream = await googleJson(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?${query}`,
    apiKey,
    { headers: { 'X-Goog-FieldMask': 'formattedAddress,addressComponents' } },
  ) as GooglePlaceResponse

  return json({
    place: {
      formattedAddress: upstream.formattedAddress?.trim() || '',
      addressComponents: (upstream.addressComponents || []).map((component) => ({
        longText: component.longText?.trim() || '',
        shortText: component.shortText?.trim() || '',
        types: Array.isArray(component.types) ? component.types : [],
      })),
    },
  })
}

async function route(request: Request): Promise<Response> {
  try {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)
    const authenticated = await authenticate(request)
    if (authenticated instanceof Response) return authenticated

    const input: unknown = await request.json().catch(() => null)
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return json({ error: 'Request body must be valid JSON.' }, 400)
    }
    const body = input as Record<string, unknown>

    if (body.action === 'profile-location-autocomplete') {
      return await autocomplete(body, authenticated)
    }
    if (!authenticated.isSuperAdmin) {
      return json({ error: 'Super-admin access is required.' }, 403)
    }
    if (body.action === 'autocomplete') {
      return await autocomplete(body, authenticated)
    }
    if (body.action === 'details') {
      return await placeDetails(body, authenticated)
    }
    return json({ error: 'Unsupported address-search action.' }, 400)
  } catch (error) {
    console.error('places API error', error)
    return json({
      error: 'Address search is temporarily unavailable. Enter the address manually.',
    }, 503)
  }
}

export default { fetch: route }
