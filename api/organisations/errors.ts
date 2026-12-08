import type { CultureXeErrorCode } from '../../shared/errorCatalog.js'

type OrganisationApiError = {
  message: string
  status: number
  code?: CultureXeErrorCode
}

function errorField(error: unknown, field: string): string {
  if (!error || typeof error !== 'object') return ''
  const value = (error as Record<string, unknown>)[field]
  return typeof value === 'string' ? value : ''
}

/**
 * Converts expected organisation write conflicts into safe, actionable API
 * responses. Raw database details remain server-side for diagnostics.
 */
export function mapOrganisationApiError(error: unknown): OrganisationApiError {
  const code = errorField(error, 'code')
  const databaseContext = [
    errorField(error, 'message'),
    errorField(error, 'details'),
    errorField(error, 'constraint'),
  ].join(' ').toLowerCase()

  if (
    code === '23505' &&
    (
      databaseContext.includes('organisations_registration_number_idx') ||
      databaseContext.includes('registration_number')
    )
  ) {
    return {
      message: 'An organisation already uses this registration number.',
      code: 'CXE-DATA-007',
      status: 409,
    }
  }

  if (code === '23505') {
    return {
      message: 'This organisation conflicts with an existing organisation.',
      code: 'CXE-DATA-002',
      status: 409,
    }
  }

  const message = error instanceof Error
    ? error.message
    : errorField(error, 'message') || 'Unexpected server error.'
  const isBadRequest =
    message.includes('valid JSON') ||
    message.includes('multipart form data')

  return { message, status: isBadRequest ? 400 : 500 }
}
