import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import type { AddressSuggestion } from '../../shared/addressSuggestions.js'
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

type GeoapifyResult = {
  place_id?: string
  formatted?: string
  address_line1?: string
  address_line2?: string
  city?: string
  county?: string
  state?: string
  postcode?: string
  country?: string
  lat?: number
  lon?: number
}

class PlacesProviderError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

const MANUAL_ENTRY_MESSAGE = 'Address search is temporarily unavailable. Enter the address manually.'
const QUOTA_MESSAGE = 'Address search has reached its usage limit. Enter the address manually.'
const PROVIDER_TIMEOUT_MS = 2500
let googleCooldown: { until: number; error: PlacesProviderError } | undefined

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

function unavailable(error: PlacesProviderError): boolean {
  return [401, 403, 408, 429].includes(error.status) || error.status >= 500
}

function unavailableResponse(error: unknown): Response {
  if (error instanceof PlacesProviderError && error.status === 429) {
    return json({ error: QUOTA_MESSAGE, code: 'CXE-RATE-001' }, 429)
  }
  return json({ error: MANUAL_ENTRY_MESSAGE }, 503)
}

async function googleJson(
  auth: Authenticated,
  url: string,
  signal: AbortSignal,
  options: RequestInit = {},
): Promise<unknown> {
  const apiKey = env('GOOGLE_MAPS_API_KEY')?.trim()
  if (!apiKey) throw new PlacesProviderError('Google Places is not configured.', 503)
  if (googleCooldown && googleCooldown.until > Date.now()) throw googleCooldown.error

  try {
    if (!await reserveRequest(auth.admin)) throw new PlacesProviderError(QUOTA_MESSAGE, 429)
    signal.throwIfAborted()
    const response = await fetch(url, {
      ...options,
      headers: {
        'X-Goog-Api-Key': apiKey,
        ...(options.headers || {}),
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)]),
    })
    if (!response.ok) throw new PlacesProviderError('Google Places rejected the request.', response.status)
    return await response.json()
  } catch (error) {
    if (signal.aborted) throw error
    const failure = error instanceof PlacesProviderError ? error : new PlacesProviderError('Google Places is unavailable.', 503)
    if (unavailable(failure)) googleCooldown = { until: Date.now() + 30_000, error: failure }
    throw failure
  }
}

function geoapifySuggestions(results: GeoapifyResult[]): AddressSuggestion[] {
  return results.flatMap((place): AddressSuggestion[] => {
    const label = place.formatted?.trim()
    const { lat, lon } = place
    if (!label || typeof lat !== 'number' || typeof lon !== 'number' ||
        !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return []
    return [{
      provider: 'geoapify',
      placeId: place.place_id || `${lat},${lon}:${label}`,
      label,
      mainText: place.address_line1?.trim() || label,
      secondaryText: place.address_line2?.trim() || '',
      address: {
        registeredAddress: label,
        city: place.city?.trim() || '',
        province: place.state?.trim() || place.county?.trim() || '',
        postalCode: place.postcode?.trim() || '',
        country: place.country?.trim() || '',
      },
    }]
  }).slice(0, 5)
}

async function geoapifyAutocomplete(input: string, apiKey: string, signal: AbortSignal): Promise<Response> {
  try {
    const query = new URLSearchParams({ text: input, apiKey, format: 'json', limit: '5' })
    const response = await fetch(`https://api.geoapify.com/v1/geocode/autocomplete?${query}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)]),
    })
    if (!response.ok) return unavailableResponse(new PlacesProviderError('Geoapify is unavailable.', response.status))
    const fallback = await response.json() as { results?: GeoapifyResult[] }
    if (!Array.isArray(fallback.results)) return unavailableResponse(null)
    return json({ suggestions: geoapifySuggestions(fallback.results) })
  } catch {
    return unavailableResponse(null)
  }
}

async function autocomplete(
  body: Record<string, unknown>,
  auth: Authenticated,
  signal: AbortSignal,
): Promise<Response> {
  const input = safeAutocompleteInput(body.input)
  const sessionToken = safeSessionToken(body.sessionToken)
  if (input.length < 3 || !sessionToken) {
    return json({ error: 'Enter at least three address characters.' }, 400)
  }
  let upstream: GoogleAutocompleteResponse
  try {
    upstream = await googleJson(auth, 'https://places.googleapis.com/v1/places:autocomplete', signal, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input,
        sessionToken,
        ...(body.action === 'profile-location-autocomplete' && {
          includedPrimaryTypes: ['street_address', 'premise', 'subpremise'],
        }),
      }),
    }) as GoogleAutocompleteResponse
  } catch (error) {
    if (signal.aborted) return unavailableResponse(error)
    if (!(error instanceof PlacesProviderError) || !unavailable(error)) return unavailableResponse(error)

    const apiKey = env('GEOAPIFY_API_KEY')?.trim()
    if (!apiKey) return unavailableResponse(error)
    return geoapifyAutocomplete(input, apiKey, signal)
  }

  const suggestions = (upstream.suggestions || []).flatMap((suggestion): AddressSuggestion[] => {
    const prediction = suggestion.placePrediction
    const placeId = safePlaceId(prediction?.placeId)
    const label = prediction?.text?.text?.trim() || ''
    if (!placeId || !label) return []
    return [{
      provider: 'google',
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
  signal: AbortSignal,
): Promise<Response> {
  const placeId = safePlaceId(body.placeId)
  const sessionToken = safeSessionToken(body.sessionToken)
  if (!placeId || !sessionToken) {
    return json({ error: 'The selected address is invalid. Try another result.' }, 400)
  }
  const query = new URLSearchParams({ sessionToken })
  let upstream: GooglePlaceResponse
  try {
    upstream = await googleJson(
      auth,
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?${query}`,
      signal,
      { headers: { 'X-Goog-FieldMask': 'formattedAddress,addressComponents' } },
    ) as GooglePlaceResponse
  } catch (error) {
    if (error instanceof PlacesProviderError && !unavailable(error)) {
      return json({ error: 'The selected address could not be loaded. Try another result.' }, 400)
    }
    return unavailableResponse(error)
  }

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
      return await autocomplete(body, authenticated, request.signal)
    }
    if (!authenticated.isSuperAdmin) {
      return json({ error: 'Super-admin access is required.' }, 403)
    }
    if (body.action === 'autocomplete') {
      return await autocomplete(body, authenticated, request.signal)
    }
    if (body.action === 'fallback-autocomplete') {
      const query = safeAutocompleteInput(body.input)
      if (query.length < 3) return json({ error: 'Enter at least three address characters.' }, 400)
      const apiKey = env('GEOAPIFY_API_KEY')?.trim()
      return apiKey ? await geoapifyAutocomplete(query, apiKey, request.signal) : unavailableResponse(null)
    }
    if (body.action === 'details') {
      return await placeDetails(body, authenticated, request.signal)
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
