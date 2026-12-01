import {
  classifyError,
  ERROR_CATALOG,
  formatUserError,
  isCultureXeErrorCode,
  type CultureXeErrorCode,
  type NormalisedError,
} from '../../../shared/errorCatalog.ts'

export type ApiErrorBody = {
  error?: unknown
  message?: unknown
  code?: unknown
  reference?: unknown
  [key: string]: unknown
}

export const CULTUREXE_ERROR_EVENT = 'culturexe:error'
export const CULTUREXE_AUTOMATIC_ERROR_EVENT = 'culturexe:automatic-error'

function errorRecord(error: unknown): Record<string, unknown> | null {
  return error && typeof error === 'object'
    ? error as Record<string, unknown>
    : null
}

export function normaliseClientError(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
  suppliedStatus?: number,
): NormalisedError {
  if (error instanceof CultureXeClientError) return error.normalised

  const record = errorRecord(error)
  // reportClientError dispatches an already-normalised object to the global
  // toast provider. Preserve its workflow-specific safe message rather than
  // classifying it a second time and replacing it with a generic catalogue
  // message. The technical detail remains console-only.
  if (
    record &&
    isCultureXeErrorCode(record.code) &&
    typeof record.message === 'string' &&
    typeof record.reference === 'string' &&
    /^CX-[A-Z0-9-]+$/.test(record.reference) &&
    Object.prototype.hasOwnProperty.call(record, 'technicalMessage')
  ) {
    return {
      code: record.code,
      message: record.message.trim(),
      reference: record.reference,
      ...(typeof record.technicalMessage === 'string'
        ? { technicalMessage: record.technicalMessage }
        : {}),
    }
  }
  const rawMessage = typeof error === 'string'
    ? error
    : record?.error ?? record?.message ?? fallback
  const formattedMatch = typeof rawMessage === 'string'
    ? rawMessage.match(/^(.*) \[((?:CXE-[A-Z]+-\d{3})|(?:CX\d{3})) · Ref (CX-[A-Z0-9-]+)\]$/)
    : null
  const status = suppliedStatus ?? (
    typeof record?.status === 'number' ? record.status : undefined
  )
  const classified = classifyError({
    message: formattedMatch?.[1] ?? rawMessage,
    code: record?.code ?? formattedMatch?.[2],
    reference: record?.reference ?? formattedMatch?.[3],
    status,
  })
  const shouldUseContextualFallback = (
    classified.code === 'CXE-SRV-001' ||
    classified.code === 'CXE-SRV-002' ||
    classified.code === 'CXE-UNK-001'
  ) && classified.technicalMessage !== classified.message
    && fallback.trim().length > 0
  const normalised = shouldUseContextualFallback
    ? { ...classified, message: fallback.trim() }
    : classified

  if (normalised.technicalMessage && normalised.message !== normalised.technicalMessage) {
    console.error(`[${normalised.reference}] ${normalised.code}`, error)
  }

  return normalised
}

const FRONTEND_CRASH_KINDS = new Set(['react-render-error', 'window-error'])
const FRONTEND_BUG_KINDS = new Set(['unhandled-rejection', 'resource-load-error'])

/**
 * Give automatically captured frontend failures a code that describes their
 * operational impact. Explicit domain codes (auth, data, survey, etc.) always
 * win so a surfaced backend failure is not incorrectly relabelled.
 */
export function normaliseCapturedError(
  error: unknown,
  origin: 'frontend' | 'backend' = 'frontend',
  context: Record<string, unknown> = {},
): NormalisedError {
  const normalised = normaliseClientError(error)
  if (origin !== 'frontend') return normalised
  if (!['CXE-VAL-001', 'CXE-UNK-001'].includes(normalised.code)) return normalised

  const kind = typeof context.kind === 'string' ? context.kind : ''
  const code: CultureXeErrorCode | null = FRONTEND_CRASH_KINDS.has(kind)
    ? 'CXE-FE-001'
    : FRONTEND_BUG_KINDS.has(kind)
      ? 'CXE-FE-002'
      : null
  if (!code) return normalised

  return {
    ...normalised,
    code,
    message: ERROR_CATALOG[code],
  }
}

export function captureClientError(
  error: unknown,
  origin: 'frontend' | 'backend' = 'frontend',
  context: Record<string, unknown> = {},
): NormalisedError {
  const record = errorRecord(error)
  const normalised = normaliseCapturedError(error, origin, context)
  if (typeof window === 'undefined') return normalised
  const status = typeof record?.status === 'number'
    ? record.status
    : error instanceof CultureXeClientError
      ? error.status
      : undefined
  window.dispatchEvent(new CustomEvent(CULTUREXE_AUTOMATIC_ERROR_EVENT, {
    detail: {
      origin,
      normalised,
      status,
      name: error instanceof Error ? error.name : null,
      stack: error instanceof Error ? error.stack : null,
      context,
    },
  }))
  return normalised
}

export function showErrorToast(error: unknown, automaticallyCapture = true): void {
  if (typeof window === 'undefined') return
  if (automaticallyCapture) captureClientError(error)
  window.dispatchEvent(new CustomEvent(CULTUREXE_ERROR_EVENT, { detail: error }))
}

export function reportClientError(
  error: unknown,
  fallback?: string,
  status?: number,
): string {
  const normalised = normaliseClientError(error, fallback, status)
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem('culturexe:last-error', JSON.stringify({
        code: normalised.code,
        reference: normalised.reference,
        message: normalised.message,
        timestamp: Date.now(),
      }))
    } catch {
      // Diagnostics are optional and must never interrupt the original flow.
    }
  }
  const record = errorRecord(error)
  const backend = error instanceof CultureXeClientError ||
    typeof record?.status === 'number' ||
    typeof record?.details === 'string' ||
    typeof record?.hint === 'string'
  captureClientError(error, backend ? 'backend' : 'frontend', {
    handled: true,
    ...(error instanceof CultureXeClientError ? error.diagnosticContext : {}),
  })
  showErrorToast(normalised, false)
  return formatUserError(normalised)
}

export function userErrorMessage(
  error: unknown,
  fallback?: string,
  status?: number,
): string {
  return formatUserError(normaliseClientError(error, fallback, status))
}

export class CultureXeClientError extends Error {
  readonly code: CultureXeErrorCode
  readonly reference: string
  readonly status: number | undefined
  readonly normalised: NormalisedError
  readonly diagnosticContext: Record<string, unknown>

  constructor(
    error: unknown,
    status?: number,
    fallback?: string,
    diagnosticContext: Record<string, unknown> = {},
  ) {
    const normalised = normaliseClientError(error, fallback, status)
    super(formatUserError(normalised))
    this.name = 'CultureXeClientError'
    this.code = normalised.code
    this.reference = normalised.reference
    this.status = status
    this.normalised = normalised
    this.diagnosticContext = diagnosticContext
  }
}

export function apiClientError(
  body: ApiErrorBody | null,
  status: number,
  fallback: string,
): CultureXeClientError {
  return new CultureXeClientError(body ?? fallback, status, fallback)
}
