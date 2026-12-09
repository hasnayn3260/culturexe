import assert from 'node:assert/strict'
import test from 'node:test'

import type { OrganisationFormValues } from '../types.ts'
import {
  hasOrganisationDraftContent,
  loadOrganisationDraft,
  organisationDraftKey,
  removeOrganisationDraft,
  saveOrganisationDraft,
} from './organisationDraft.ts'

function values(): OrganisationFormValues {
  return {
    name: '', tradingName: '', registrationNumber: '', organisationType: '',
    sector: '', employeeCount: '', website: '', yearEstablished: '', logo: null,
    banner: null, countryOfRegistration: 'South Africa', registeredAddress: '',
    city: '', province: '', postalCode: '', country: 'South Africa',
    generalEmail: '', mainPhone: '', emailDomain: '', ownerProfileId: '',
    contactFirstName: '', contactSurname: '', contactJobTitle: '',
    contactEmail: '', contactPhone: '', contactDepartment: '',
    timezone: 'Africa/Johannesburg', preferredLocale: 'en-ZA',
    externalReference: '', status: 'onboarding',
  }
}

function memoryStorage() {
  const entries = new Map<string, string>()
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  }
}

test('stores and restores organisation fields without trying to persist files', () => {
  const storage = memoryStorage()
  const defaults = values()
  const current = {
    ...defaults,
    name: 'Draft Company',
    logo: new File(['logo'], 'logo.png', { type: 'image/png' }),
  }
  const key = organisationDraftKey('user-1')

  saveOrganisationDraft(storage, key, current, new Date('2026-12-09T08:00:00Z'))
  const restored = loadOrganisationDraft(storage, key, defaults)

  assert.equal(restored?.values.name, 'Draft Company')
  assert.equal(restored?.values.logo, null)
  assert.equal(restored?.omittedFiles.logo, true)
  assert.equal(restored?.savedAt, '2026-12-09T08:00:00.000Z')
})

test('recognises meaningful changes and removes saved drafts', () => {
  const storage = memoryStorage()
  const defaults = values()
  const key = organisationDraftKey('user-2')

  assert.equal(hasOrganisationDraftContent(defaults, defaults), false)
  assert.equal(hasOrganisationDraftContent({ ...defaults, city: 'Rosebank' }, defaults), true)

  saveOrganisationDraft(storage, key, { ...defaults, city: 'Rosebank' })
  removeOrganisationDraft(storage, key)
  assert.equal(loadOrganisationDraft(storage, key, defaults), null)
})
