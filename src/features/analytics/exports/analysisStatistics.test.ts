import assert from 'node:assert/strict'
import test from 'node:test'

import {
  calculateDescriptiveStatistics,
  calculateLikertDistribution,
} from './analysisStatistics.ts'

test('calculates descriptive statistics using population variance', () => {
  const statistics = calculateDescriptiveStatistics([1, 2, 3, 4, 5])

  assert.equal(statistics.count, 5)
  assert.equal(statistics.minimum, 1)
  assert.equal(statistics.maximum, 5)
  assert.equal(statistics.mean, 3)
  assert.equal(statistics.median, 3)
  assert.equal(statistics.variance, 2)
  assert.equal(statistics.standardDeviation, Math.sqrt(2))
})

test('handles an even median and ignores non-numeric values', () => {
  const statistics = calculateDescriptiveStatistics([1, '2', null, 'no', 4, 5])

  assert.equal(statistics.count, 4)
  assert.equal(statistics.median, 3)
})

test('returns empty statistics when no numeric answers exist', () => {
  const statistics = calculateDescriptiveStatistics(['', undefined, 'no'])

  assert.equal(statistics.count, 0)
  assert.equal(statistics.mean, null)
  assert.equal(statistics.standardDeviation, null)
})

test('groups Likert answers into unfavourable, neutral and favourable', () => {
  const distribution = calculateLikertDistribution([1, 2, 3, 4, 5, 5])

  assert.deepEqual(distribution.counts, [1, 1, 1, 1, 2])
  assert.equal(distribution.unfavourablePercentage, 2 / 6)
  assert.equal(distribution.neutralPercentage, 1 / 6)
  assert.equal(distribution.favourablePercentage, 3 / 6)
})
