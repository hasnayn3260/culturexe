import assert from 'node:assert/strict'
import test from 'node:test'

import { mapOrganisationApiError } from './errors.ts'

test('maps a duplicate registration number to a safe conflict response', () => {
  const mapped = mapOrganisationApiError({
    code: '23505',
    details: 'Key (lower(registration_number))=(2026/04/06) already exists.',
    message:
      'duplicate key value violates unique constraint "organisations_registration_number_idx"',
  })

  assert.deepEqual(mapped, {
    message: 'An organisation already uses this registration number.',
    code: 'CXE-DATA-007',
    status: 409,
  })
})

test('maps another organisation uniqueness conflict without leaking details', () => {
  const mapped = mapOrganisationApiError({
    code: '23505',
    message: 'duplicate key value violates unique constraint "some_future_idx"',
  })

  assert.deepEqual(mapped, {
    message: 'This organisation conflicts with an existing organisation.',
    code: 'CXE-DATA-002',
    status: 409,
  })
})
