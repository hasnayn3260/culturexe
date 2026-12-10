import supabase from '@/lib/supabaseClient'
import {
  CultureXeClientError,
  type ApiErrorBody,
} from '@/lib/errors/normaliseClientError'

import type {
  CreateManagedUserInput,
  ManagedUser,
  UpdateManagedUserInput,
  UserAction,
} from '../types'
import type {
  UserImportResult,
  UserImportValues,
} from '../import/userImportSchema'

const ADMIN_USERS_ENDPOINT = '/api/users'
const ADMIN_USERS_IMPORT_ENDPOINT = '/api/users/import'

type UsersApiErrorBody = ApiErrorBody & {
  results?: unknown
}

type UsersResponse = {
  users: ManagedUser[]
}

type UserResponse = {
  user: ManagedUser
}

type ActionResponse = {
  id: string
  action: UserAction
}

export type BulkUserImportResponse = {
  results: UserImportResult[]
  total: number
  created: number
  updated: number
  skipped: number
  duplicates: number
  failed: number
}

export type UserImportProgress = {
  completed: number
  total: number
  percentage: number
  result?: UserImportResult
}

export type UserImportProgressCallback = (progress: UserImportProgress) => void

const USER_IMPORT_BATCH_SIZE = 10

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
}

export class AdminUsersApiError extends CultureXeClientError {
  readonly results: UserImportResult[]

  constructor(
    error: unknown,
    status: number,
    results: UserImportResult[] = [],
  ) {
    super(error, status, 'Unable to manage users.')
    this.name = 'AdminUsersApiError'
    this.results = results
  }
}

function isUserImportResult(value: unknown): value is UserImportResult {
  if (!value || typeof value !== 'object') return false

  const result = value as Record<string, unknown>
  const statuses = ['pending', 'created', 'updated', 'skipped', 'failed']

  return typeof result.rowNumber === 'number' &&
    typeof result.email === 'string' &&
    typeof result.status === 'string' && statuses.includes(result.status) &&
    (result.message === undefined || typeof result.message === 'string') &&
    (result.reason === undefined || result.reason === 'duplicate' || result.reason === 'existing_account') &&
    isManagerCheck(result.managerCheck)
}

function isManagerCheck(value: unknown): boolean {
  if (value === undefined) return true
  if (!value || typeof value !== 'object') return false

  const check = value as Record<string, unknown>
  return check.status === 'existing' ||
    (check.status === 'in_csv' && Number.isInteger(check.rowNumber)) ||
    ((check.status === 'missing' || check.status === 'unavailable') && typeof check.message === 'string')
}

type IndexedImportRow = { values: UserImportValues; rowNumber: number }

function partitionDuplicateImportRows(rows: UserImportValues[]): {
  uniqueRows: IndexedImportRow[]
  duplicateResults: UserImportResult[]
} {
  const uniqueRows: IndexedImportRow[] = []
  const duplicateResults: UserImportResult[] = []
  const seenEmails = new Map<string, number>()
  const seenUsernames = new Map<string, number>()
  const seenPhones = new Map<string, number>()

  rows.forEach((values, index) => {
    const rowNumber = index + 2
    const candidates = [
      { label: 'Email', value: values.email.trim().toLowerCase(), seen: seenEmails },
      { label: 'Username', value: values.username.trim().toLowerCase(), seen: seenUsernames },
      { label: 'Phone number', value: values.phone.replace(/\D/g, ''), seen: seenPhones },
    ]
    const duplicate = candidates.find(({ value, seen }) => value && seen.has(value))

    if (duplicate) {
      const firstRowNumber = duplicate.seen.get(duplicate.value)!
      duplicateResults.push({
        rowNumber,
        email: values.email,
        status: 'skipped',
        reason: 'duplicate',
        message: `${duplicate.label} duplicates row ${firstRowNumber}. Row ${firstRowNumber} was kept and this row was skipped.`,
      })
      return
    }

    for (const { value, seen } of candidates) {
      if (value) seen.set(value, rowNumber)
    }
    uniqueRows.push({ values, rowNumber })
  })

  return { uniqueRows, duplicateResults }
}

function readImportResults(value: unknown): UserImportResult[] {
  return Array.isArray(value) ? value.filter(isUserImportResult) : []
}

async function getAccessToken(): Promise<string> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession()

  if (error) throw new AdminUsersApiError(error, 401)
  if (!session?.access_token) {
    throw new AdminUsersApiError('Your session has expired. Sign in again.', 401)
  }

  return session.access_token
}

async function readResponseBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) return null

  try {
    return await response.json()
  } catch {
    return null
  }
}

async function adminUsersRequest<T>(
  options: RequestOptions = {},
  endpoint = ADMIN_USERS_ENDPOINT,
): Promise<T> {
  const accessToken = await getAccessToken()
  const response = await fetch(endpoint, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body === undefined
        ? {}
        : { 'Content-Type': 'application/json' }),
    },
    body: options.body === undefined
      ? undefined
      : JSON.stringify(options.body),
    signal: options.signal,
  })

  const body = await readResponseBody(response)

  if (!response.ok) {
    const errorBody = body as UsersApiErrorBody | null
    throw new AdminUsersApiError(
      errorBody ?? 'Unable to manage users.',
      response.status,
      readImportResults(errorBody?.results),
    )
  }

  return body as T
}

export async function listManagedUsers(
  signal?: AbortSignal,
): Promise<ManagedUser[]> {
  const response = await adminUsersRequest<UsersResponse>({ signal })
  return response.users
}

export async function createManagedUser(
  values: CreateManagedUserInput,
): Promise<ManagedUser> {
  const response = await adminUsersRequest<UserResponse>({
    method: 'POST',
    body: { values },
  })

  return response.user
}

export async function updateManagedUser(
  input: UpdateManagedUserInput,
): Promise<ManagedUser> {
  const { id, ...values } = input
  const response = await adminUsersRequest<UserResponse>({
    method: 'PATCH',
    body: { id, action: 'update', values },
  })

  return response.user
}

async function setManagedUserAction(
  id: string,
  action: Exclude<UserAction, 'delete'>,
): Promise<void> {
  await adminUsersRequest<ActionResponse>({
    method: 'PATCH',
    body: { id, action },
  })
}

export async function activateManagedUser(id: string): Promise<void> {
  await setManagedUserAction(id, 'activate')
}

export async function deactivateManagedUser(id: string): Promise<void> {
  await setManagedUserAction(id, 'deactivate')
}

export async function resendManagedUserAccessEmail(id: string, bounceMessageId: string): Promise<void> {
  await adminUsersRequest({
    method: 'PATCH',
    body: { id, action: 'resend_access_email', bounceMessageId },
  })
}

export async function deleteManagedUser(id: string): Promise<void> {
  await adminUsersRequest<ActionResponse>({
    method: 'DELETE',
    body: { id, action: 'delete' },
  })
}

function importRequestRows(organisationId: string, rows: IndexedImportRow[]) {
  return {
    organisationId,
    rows: rows.map(({ values }) => values),
    rowNumbers: rows.map(({ rowNumber }) => rowNumber),
  }
}

export async function previewManagedUserImport(
  organisationId: string,
  rows: UserImportValues[],
  skipExisting: boolean,
  signal?: AbortSignal,
): Promise<UserImportResult[]> {
  const { uniqueRows, duplicateResults } = partitionDuplicateImportRows(rows)
  const response = await adminUsersRequest<{ results?: unknown }>({
    method: 'POST',
    body: { ...importRequestRows(organisationId, uniqueRows), skipExisting, validateOnly: true, previewOnly: true },
    signal,
  }, ADMIN_USERS_IMPORT_ENDPOINT)
  const results = readImportResults(response?.results)
  const checkedRows = new Set(results.map(({ rowNumber }) => rowNumber))
  if (
    results.length !== uniqueRows.length ||
    uniqueRows.some(({ rowNumber }) => !checkedRows.has(rowNumber)) ||
    results.some(({ status }) => status === 'pending')
  ) {
    throw new Error('The server returned an incomplete import preview. Retry the check.')
  }
  return [...results, ...duplicateResults]
}

export async function importManagedUsers(
  organisationId: string,
  rows: UserImportValues[],
  skipExisting: boolean,
  onProgress?: UserImportProgressCallback,
): Promise<BulkUserImportResponse> {
  const requestImport = <T>(body: unknown) =>
    adminUsersRequest<T>({ method: 'POST', body }, ADMIN_USERS_IMPORT_ENDPOINT)

  const { uniqueRows, duplicateResults } = partitionDuplicateImportRows(rows)

  // Validate the complete set of rows that will be processed before creating anything. This preserves the
  // all-or-nothing validation contract even though execution is batched.
  const validation = await requestImport<{ results?: UserImportResult[] }>({
    ...importRequestRows(organisationId, uniqueRows),
    skipExisting,
    validateOnly: true,
  })

  const skippedResults = [...duplicateResults, ...(validation.results ?? [])]
  const skippedRowNumbers = new Set(skippedResults.map(({ rowNumber }) => rowNumber))
  const indexedRows = uniqueRows.filter(({ rowNumber }) => !skippedRowNumbers.has(rowNumber))
  const priority = (position: UserImportValues['position']) => {
    if (position === 'Senior Manager') return 0
    if (position === 'Manager') return 1
    return 2
  }
  indexedRows.sort((first, second) =>
    priority(first.values.position) - priority(second.values.position) ||
    first.rowNumber - second.rowNumber,
  )
  const managerCount = indexedRows.filter(({ values }) => priority(values.position) < 2).length

  const results: UserImportResult[] = [...skippedResults]
  onProgress?.({ completed: 0, total: rows.length, percentage: 0 })
  skippedResults.forEach((result, index) => {
    const completed = index + 1
    onProgress?.({
      completed,
      total: rows.length,
      percentage: Math.round((completed / rows.length) * 100),
      result,
    })
  })

  for (let offset = 0; offset < indexedRows.length;) {
    const stageEnd = offset < managerCount ? managerCount : indexedRows.length
    const batch = indexedRows.slice(offset, Math.min(offset + USER_IMPORT_BATCH_SIZE, stageEnd))
    const response = await requestImport<BulkUserImportResponse>({
      organisationId,
      skipExisting,
      // Manager links are applied after every account exists, avoiding
      // cross-batch ordering failures in reporting chains.
      rows: batch.map(({ values }) => ({ ...values, managerEmail: '' })),
      rowNumbers: batch.map(({ rowNumber }) => rowNumber),
    })
    results.push(...response.results)
    offset += batch.length

    const completed = skippedResults.length + offset
    onProgress?.({
      completed,
      total: rows.length,
      percentage: Math.round((completed / rows.length) * 100),
      result: response.results.at(-1),
    })
  }

  const resultsByRow = new Map(results.map((result) => [result.rowNumber, result]))
  const managerRows = indexedRows.filter(({ values, rowNumber }) => {
    const result = resultsByRow.get(rowNumber)
    return values.managerEmail && (
      result?.status === 'created' || (!skipExisting && result?.status === 'updated')
    )
  })
  for (let offset = 0; offset < managerRows.length; offset += USER_IMPORT_BATCH_SIZE) {
    const batch = managerRows.slice(offset, offset + USER_IMPORT_BATCH_SIZE)
    const response = await requestImport<BulkUserImportResponse>({
      organisationId,
      skipExisting,
      rows: batch.map(({ values }) => values),
      rowNumbers: batch.map(({ rowNumber }) => rowNumber),
      ...(skipExisting && { createdUserIds: batch.map(({ rowNumber }) => resultsByRow.get(rowNumber)?.userId) }),
      linkManagersOnly: true,
    })

    for (const managerResult of response.results) {
      if (managerResult.status !== 'failed') continue
      const importedResult = results.find(
        (result) => result.rowNumber === managerResult.rowNumber,
      )
      if (importedResult) {
        importedResult.status = 'failed'
        importedResult.message = managerResult.message
        importedResult.managerCheck = managerResult.managerCheck
      } else {
        results.push(managerResult)
      }
    }
  }

  results.sort((first, second) => first.rowNumber - second.rowNumber)
  const count = (status: UserImportResult['status']) =>
    results.filter((result) => result.status === status).length

  return {
    results,
    total: results.length,
    created: count('created'),
    updated: count('updated'),
    skipped: count('skipped'),
    duplicates: results.filter((result) => result.reason === 'duplicate').length,
    failed: count('failed'),
  }
}
