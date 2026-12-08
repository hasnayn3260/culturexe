import assert from 'node:assert/strict'
import test from 'node:test'

import {
  apiClientError,
  normaliseCapturedError,
  normaliseClientError,
  userErrorMessage,
} from './normaliseClientError.ts'

test('uses backend code and reference in the user-facing message', () => {
  const error = apiClientError({
    error: 'An account already uses this phone number.',
    code: 'CXE-DATA-004',
    reference: 'CX-TEST1234',
  }, 400, 'Unable to save the user.')

  assert.equal(error.code, 'CXE-DATA-004')
  assert.equal(error.reference, 'CX-TEST1234')
  assert.match(error.message, /CXE-DATA-004 · Ref CX-TEST1234/)
})

test('preserves the duplicate organisation registration error from the API', () => {
  const error = apiClientError({
    error: 'An organisation already uses this registration number.',
    code: 'CXE-DATA-007',
    reference: 'CX-ORGNUMBER',
  }, 409, 'Unable to manage organisations.')

  assert.equal(error.code, 'CXE-DATA-007')
  assert.equal(
    error.normalised.message,
    'An organisation already uses this registration number.',
  )
  assert.match(error.message, /CXE-DATA-007 · Ref CX-ORGNUMBER/)
})

test('classifies a raw duplicate registration constraint if it bypasses the API mapper', () => {
  const error = normaliseClientError({
    code: '23505',
    message:
      'duplicate key value violates unique constraint "organisations_registration_number_idx"',
  }, 'Unable to manage organisations.', 409)

  assert.equal(error.code, 'CXE-DATA-007')
  assert.equal(
    error.message,
    'An organisation already uses this registration number.',
  )
})

test('suppresses raw server details when the backend is not normalised', () => {
  const error = normaliseClientError(
    new Error('AuthRetryableFetchError HTTP 500'),
    'Unable to complete the request.',
    500,
  )

  assert.equal(error.code, 'CXE-SRV-001')
  assert.doesNotMatch(userErrorMessage(error), /AuthRetryableFetchError/)
})

test('keeps safe local validation text and adds a support reference', () => {
  const message = userErrorMessage(new Error('Select at least one user.'))
  assert.match(message, /^Select at least one user\./)
  assert.match(message, /CXE-VAL-001 · Ref CX-/)
})

test('does not mistake profiles for a file-processing error', () => {
  const error = normaliseClientError({
    message: 'relation "profiles" does not exist',
    code: '42P01',
  }, 'The news update could not be saved.')

  assert.equal(error.code, 'CXE-SRV-001')
  assert.equal(error.message, 'The news update could not be saved.')
  assert.doesNotMatch(userErrorMessage(error), /relation|profiles/i)
})

test('keeps registered user-friendly errors instead of replacing them with a fallback', () => {
  const error = normaliseClientError({
    message: 'duplicate phone number',
  }, 'The user could not be saved.')

  assert.equal(error.code, 'CXE-DATA-004')
  assert.equal(error.message, 'duplicate phone number')
})

test('suppresses PostgREST schema-cache details and uses workflow context', () => {
  const error = normaliseClientError({
    message: 'Could not find the function public.list_organisation_culture_score_history in the schema cache',
    code: 'PGRST202',
  }, 'Culture score history is temporarily unavailable. Contact support with the reference below.')

  assert.equal(error.code, 'CXE-SRV-002')
  assert.equal(
    error.message,
    'Culture score history is temporarily unavailable. Contact support with the reference below.',
  )
  assert.doesNotMatch(userErrorMessage(error), /schema cache|list_organisation/i)
})

test('classifies a missing database column as unavailable server functionality', () => {
  const error = normaliseClientError({
    message: 'column survey.archived_at does not exist',
    code: '42703',
  }, 'Survey management is temporarily unavailable.')

  assert.equal(error.code, 'CXE-SRV-002')
  assert.equal(error.message, 'Survey management is temporarily unavailable.')
  assert.doesNotMatch(userErrorMessage(error), /archived_at|42703/i)
})

test('extracts a PostgreSQL code from a failed HTTP response body', () => {
  const error = normaliseClientError(
    new Error('{"code":"42703","details":null,"hint":null,"message":"column survey.analytics_excluded does not exist"}'),
    'Survey management is temporarily unavailable.',
    400,
  )

  assert.equal(error.code, 'CXE-SRV-002')
  assert.equal(error.message, 'Survey management is temporarily unavailable.')
  assert.doesNotMatch(userErrorMessage(error), /analytics_excluded|42703/i)
})

test('classifies an ambiguous database query as a server defect, not validation', () => {
  const error = normaliseClientError(
    new Error('{"code":"42702","details":"It could refer to either a PL/pgSQL variable or a table column.","hint":null,"message":"column reference respondent_id is ambiguous"}'),
    'The survey visit could not be recorded.',
    400,
  )

  assert.equal(error.code, 'CXE-SRV-001')
  assert.equal(error.message, 'The survey visit could not be recorded.')
  assert.doesNotMatch(userErrorMessage(error), /respondent_id|42702|PL\/pgSQL/i)
})

test('keeps the contextual message when a normalised error reaches the toast provider', () => {
  const once = normaliseClientError({
    message: 'Could not find the function public.list_client_theme_summaries in the schema cache',
    code: 'PGRST202',
  }, 'Published result themes are not enabled yet. Ask an administrator to complete the latest database update.')

  const twice = normaliseClientError(once)
  assert.equal(twice.message, once.message)
  assert.equal(twice.code, 'CXE-SRV-002')
  assert.equal(twice.reference, once.reference)
  assert.doesNotMatch(userErrorMessage(twice), /Something went wrong/i)
})

test('classifies an unhandled React render failure as a frontend crash', () => {
  const error = normaliseCapturedError(
    new TypeError("Cannot read properties of null (reading 'inst')"),
    'frontend',
    { kind: 'react-render-error' },
  )

  assert.equal(error.code, 'CXE-FE-001')
  assert.match(error.message, /page encountered an unexpected error/i)
  assert.match(error.technicalMessage || '', /reading 'inst'/)
})

test('classifies a non-render frontend failure as a frontend bug', () => {
  const error = normaliseCapturedError(
    new Error('Unexpected client operation failure'),
    'frontend',
    { kind: 'unhandled-rejection' },
  )

  assert.equal(error.code, 'CXE-FE-002')
  assert.match(error.message, /part of the page/i)
})

test('does not replace a backend domain code with a frontend code', () => {
  const error = normaliseCapturedError({
    code: 'CXE-DATA-004',
    message: 'An account already uses this phone number.',
    reference: 'CX-PHONE01',
    technicalMessage: 'duplicate phone number',
  }, 'frontend', { kind: 'unhandled-rejection' })

  assert.equal(error.code, 'CXE-DATA-004')
})

test('keeps raw browser network wording out of the safe message', () => {
  const error = normaliseClientError(new TypeError('Failed to fetch'))

  assert.equal(error.code, 'CXE-NET-001')
  assert.match(error.message, /service could not be reached/i)
  assert.equal(error.technicalMessage, 'Failed to fetch')
})

test('maps the database email-MFA guard to a specific verification message', () => {
  const error = normaliseClientError({
    message: 'CX008: Email verification is required for this client session.',
    code: 'P0001',
  })

  assert.equal(error.code, 'CX008')
  assert.equal(error.message, 'Verify your email to continue.')
  assert.doesNotMatch(userErrorMessage(error), /client_email_mfa|P0001/i)
})
