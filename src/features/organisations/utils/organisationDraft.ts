import type { OrganisationFormValues } from '../types'

const DRAFT_VERSION = 1

const DRAFT_FIELDS = [
  'name',
  'tradingName',
  'registrationNumber',
  'organisationType',
  'sector',
  'employeeCount',
  'website',
  'yearEstablished',
  'countryOfRegistration',
  'registeredAddress',
  'city',
  'province',
  'postalCode',
  'country',
  'generalEmail',
  'mainPhone',
  'emailDomain',
  'ownerProfileId',
  'contactFirstName',
  'contactSurname',
  'contactJobTitle',
  'contactEmail',
  'contactPhone',
  'contactDepartment',
  'timezone',
  'preferredLocale',
  'externalReference',
  'status',
] as const satisfies ReadonlyArray<keyof OrganisationFormValues>

type DraftField = (typeof DRAFT_FIELDS)[number]
type OrganisationDraftValues = Pick<OrganisationFormValues, DraftField>

type StoredOrganisationDraft = {
  version: number
  savedAt: string
  values: OrganisationDraftValues
  omittedFiles: {
    logo: boolean
    banner: boolean
  }
}

type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export type LoadedOrganisationDraft = {
  savedAt: string
  values: OrganisationFormValues
  omittedFiles: StoredOrganisationDraft['omittedFiles']
}

export function organisationDraftKey(userId: string): string {
  return `culturexe:organisation-create-draft:${userId}`
}

function draftValues(values: OrganisationFormValues): OrganisationDraftValues {
  return Object.fromEntries(
    DRAFT_FIELDS.map((field) => [field, values[field]]),
  ) as OrganisationDraftValues
}

export function hasOrganisationDraftContent(
  values: OrganisationFormValues,
  defaults: OrganisationFormValues,
): boolean {
  return Boolean(values.logo || values.banner) || DRAFT_FIELDS.some(
    (field) => values[field] !== defaults[field],
  )
}

export function saveOrganisationDraft(
  storage: DraftStorage,
  key: string,
  values: OrganisationFormValues,
  now = new Date(),
): string {
  const savedAt = now.toISOString()
  const draft: StoredOrganisationDraft = {
    version: DRAFT_VERSION,
    savedAt,
    values: draftValues(values),
    omittedFiles: {
      logo: Boolean(values.logo),
      banner: Boolean(values.banner),
    },
  }

  storage.setItem(key, JSON.stringify(draft))
  return savedAt
}

export function loadOrganisationDraft(
  storage: DraftStorage,
  key: string,
  defaults: OrganisationFormValues,
): LoadedOrganisationDraft | null {
  const stored = storage.getItem(key)
  if (!stored) return null

  try {
    const draft = JSON.parse(stored) as Partial<StoredOrganisationDraft>
    if (
      draft.version !== DRAFT_VERSION ||
      typeof draft.savedAt !== 'string' ||
      !draft.values ||
      typeof draft.values !== 'object'
    ) {
      storage.removeItem(key)
      return null
    }

    const values = { ...defaults }
    for (const field of DRAFT_FIELDS) {
      const value = draft.values[field]
      if (typeof value === 'string') {
        Object.assign(values, { [field]: value })
      }
    }

    return {
      savedAt: draft.savedAt,
      values,
      omittedFiles: {
        logo: Boolean(draft.omittedFiles?.logo),
        banner: Boolean(draft.omittedFiles?.banner),
      },
    }
  } catch {
    storage.removeItem(key)
    return null
  }
}

export function removeOrganisationDraft(
  storage: DraftStorage,
  key: string,
): void {
  storage.removeItem(key)
}
