import assert from 'node:assert/strict'
import test from 'node:test'

import { automaticIncidentKey, isExpectedRequestAbort } from './automaticIncident.ts'

test('correlates fetch and handled forms of the same database failure', () => {
  const handled = automaticIncidentKey({
    code: 'CXE-SRV-002',
    route: '/app',
    technicalMessage: 'column survey.archived_at does not exist',
  })
  const intercepted = automaticIncidentKey({
    code: 'CXE-SRV-002',
    route: '/app',
    technicalMessage: '{"code":"42703","details":null,"message":"column survey.archived_at does not exist"}',
  })

  assert.equal(intercepted, handled)
})

test('does not correlate distinct failures on the same route', () => {
  const first = automaticIncidentKey({
    code: 'CXE-SRV-002',
    route: '/app',
    technicalMessage: 'column survey.archived_at does not exist',
  })
  const second = automaticIncidentKey({
    code: 'CXE-SRV-002',
    route: '/app',
    technicalMessage: 'column survey.analytics_excluded does not exist',
  })

  assert.notEqual(first, second)
})

test('recognises normal AbortController cancellation errors', () => {
  const controller = new AbortController()
  controller.abort()

  assert.equal(isExpectedRequestAbort(new Error('anything'), controller.signal), true)
  assert.equal(isExpectedRequestAbort({ name: 'AbortError', message: 'signal is aborted without reason' }), true)
  assert.equal(isExpectedRequestAbort({ name: 'TypeError', message: 'Failed to fetch' }), false)
})
