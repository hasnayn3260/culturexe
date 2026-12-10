import supabase from '@/lib/supabaseClient'

import type { AddressSuggestion } from '../../../../shared/addressSuggestions.ts'
import type { GoogleAddressComponent } from '../utils/googlePlaces'

const ENDPOINT = '/api/places'

export type { AddressSuggestion } from '../../../../shared/addressSuggestions.ts'

export function newPlacesSessionToken(): string {
  return globalThis.crypto?.randomUUID?.() ||
    `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`
}

type PlacesErrorBody = { error?: string; message?: string }

export class PlacesRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

async function accessToken(): Promise<string> {
  const { data: { session }, error } = await supabase.auth.getSession()
  if (error || !session?.access_token) {
    throw new Error('Your session has expired. Sign in again.')
  }
  return session.access_token
}

async function request<T>(
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal,
  })

  let responseBody: unknown = null
  try {
    responseBody = await response.json()
  } catch {
    // A useful fallback is provided below for non-JSON proxy failures.
  }

  if (!response.ok) {
    const error = responseBody as PlacesErrorBody | null
    if (response.status >= 500) {
      throw new PlacesRequestError(
        'Address search is temporarily unavailable. Enter the address manually.',
        response.status,
      )
    }
    throw new PlacesRequestError(
      error?.error || error?.message ||
      'Address search is temporarily unavailable. Enter the address manually.',
      response.status,
    )
  }

  return responseBody as T
}

export async function findAddressSuggestions(
  input: string,
  sessionToken: string,
  signal?: AbortSignal,
  action: 'autocomplete' | 'profile-location-autocomplete' | 'fallback-autocomplete' = 'autocomplete',
): Promise<AddressSuggestion[]> {
  const response = await request<{ suggestions: AddressSuggestion[] }>({
    action, input, sessionToken,
  }, signal)
  return response.suggestions || []
}

export async function getAddressPlace(
  placeId: string,
  sessionToken: string,
  signal?: AbortSignal,
): Promise<{
  formattedAddress: string
  addressComponents: GoogleAddressComponent[]
}> {
  const response = await request<{
    place: {
      formattedAddress: string
      addressComponents: GoogleAddressComponent[]
    }
  }>({ action: 'details', placeId, sessionToken }, signal)
  return response.place
}
