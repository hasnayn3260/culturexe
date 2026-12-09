export const GOOGLE_PLACES_FREE_TIER_CEILING = 9_300
export const DEFAULT_GOOGLE_PLACES_MONTHLY_LIMIT = 9_000

export function googlePlacesMonthlyLimit(value: string | undefined): number {
  const parsed = Number.parseInt(value || '', 10)
  if (!Number.isFinite(parsed) || parsed < 1) {
    return DEFAULT_GOOGLE_PLACES_MONTHLY_LIMIT
  }

  return Math.min(parsed, GOOGLE_PLACES_FREE_TIER_CEILING)
}

export function safeAutocompleteInput(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, 200)
}

export function safeSessionToken(value: unknown): string {
  if (typeof value !== 'string') return ''
  const token = value.trim()
  return /^[a-zA-Z0-9_-]{16,80}$/.test(token) ? token : ''
}

export function safePlaceId(value: unknown): string {
  if (typeof value !== 'string') return ''
  const placeId = value.trim()
  return /^[a-zA-Z0-9_-]{10,300}$/.test(placeId) ? placeId : ''
}
