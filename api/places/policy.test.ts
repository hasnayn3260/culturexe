import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEFAULT_GOOGLE_PLACES_MONTHLY_LIMIT,
  GOOGLE_PLACES_FREE_TIER_CEILING,
  googlePlacesMonthlyLimit,
  safeAutocompleteInput,
  safePlaceId,
  safeSessionToken,
} from './policy.ts'

test('defaults to a conservative monthly request limit', () => {
  assert.equal(googlePlacesMonthlyLimit(undefined), DEFAULT_GOOGLE_PLACES_MONTHLY_LIMIT)
  assert.equal(googlePlacesMonthlyLimit('invalid'), DEFAULT_GOOGLE_PLACES_MONTHLY_LIMIT)
})

test('never permits configuration above the free-tier ceiling', () => {
  assert.equal(googlePlacesMonthlyLimit('100000'), GOOGLE_PLACES_FREE_TIER_CEILING)
  assert.equal(googlePlacesMonthlyLimit('8000'), 8_000)
})

test('sanitises upstream request identifiers', () => {
  assert.equal(safeAutocompleteInput(`  ${'a'.repeat(250)}  `).length, 200)
  assert.equal(safeSessionToken('invalid token'), '')
  assert.equal(safeSessionToken('abcdefghijklmnop'), 'abcdefghijklmnop')
  assert.equal(safePlaceId('short'), '')
  assert.equal(safePlaceId('ChIJN1t_tDeuEmsRUsoyG83frY4'), 'ChIJN1t_tDeuEmsRUsoyG83frY4')
})
