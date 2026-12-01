type AutomaticIncidentInput = {
  code?: string
  route: string
  technicalMessage: string
}

/**
 * AbortController cancellations are normal request lifecycle events. They
 * occur during refreshes, route changes and React cleanup and must not be
 * recorded as application or backend failures.
 */
export function isExpectedRequestAbort(error: unknown, signal?: AbortSignal | null): boolean {
  if (signal?.aborted) return true
  if (!error || typeof error !== 'object') return false
  const record = error as Record<string, unknown>
  return record.name === 'AbortError' || record.code === 20
}

function embeddedMessage(value: string): string {
  if (!value.trim().startsWith('{')) return value
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>
    if (typeof parsed.message === 'string') return parsed.message
    if (typeof parsed.error === 'string') return parsed.error
  } catch {
    // Non-JSON technical messages are already suitable for correlation.
  }
  return value
}

function stableMessage(value: string): string {
  return embeddedMessage(value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 1000)
}

/**
 * Correlates the same failure when it is observed by both the fetch net and a
 * feature's handled-error path. The origin is deliberately excluded.
 */
export function automaticIncidentKey(input: AutomaticIncidentInput): string {
  return [
    input.code || 'CXE-UNK-001',
    input.route.split('?')[0],
    stableMessage(input.technicalMessage),
  ].join('|')
}
