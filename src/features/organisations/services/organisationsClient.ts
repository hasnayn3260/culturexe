import supabase from '@/lib/supabaseClient'
import {
  CultureXeClientError,
  type ApiErrorBody,
} from '@/lib/errors/normaliseClientError'

import type {
  CreateManagedOrganisationInput,
  ManagedOrganisation,
  OrganisationFormValues,
  OrganisationOwnerCandidate,
  UpdateManagedOrganisationInput,
} from '../types'
import {
  OrganisationImagePayloadError,
  prepareOrganisationImages,
} from '../utils/prepareOrganisationImages'

const ADMIN_ORGANISATIONS_ENDPOINT = '/api/organisations'

type OrganisationsResponse = {
  organisations: ManagedOrganisation[]
  ownerCandidates: OrganisationOwnerCandidate[]
}

type OrganisationResponse = {
  organisation: ManagedOrganisation
}

type DeleteResponse = {
  id: string
  action: 'delete'
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown | FormData
  signal?: AbortSignal
}

function missingResponseError(status: number): ApiErrorBody {
  if (status === 400 || status === 422) {
    return {
      code: 'CXE-VAL-001',
      error: 'Check the organisation details and branding images, then try again.',
    }
  }

  if (status === 409) {
    return {
      code: 'CXE-DATA-002',
      error: 'This organisation conflicts with existing information. Check its registration number and details.',
    }
  }

  return {
    code: status >= 500 ? 'CXE-SRV-001' : 'CXE-UNK-001',
    error: status >= 500
      ? 'Organisation management is temporarily unavailable. Try again shortly.'
      : 'The organisation request could not be completed. Try again.',
  }
}

export class AdminOrganisationsApiError extends CultureXeClientError {
  constructor(error: unknown, status: number) {
    super(
      error,
      status,
      status >= 500
        ? 'Organisation management is temporarily unavailable. Try again shortly.'
        : 'The organisation request could not be completed. Check the details and try again.',
    )
    this.name = 'AdminOrganisationsApiError'
  }
}

async function accessToken(): Promise<string> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession()

  if (error) throw new AdminOrganisationsApiError(error, 401)
  if (!session?.access_token) {
    throw new AdminOrganisationsApiError(
      'Your session has expired. Sign in again.',
      401,
    )
  }

  return session.access_token
}

async function responseBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) return null

  try {
    return await response.json()
  } catch {
    return null
  }
}

async function organisationsRequest<T>(
  options: RequestOptions = {},
): Promise<T> {
  const token = await accessToken()
  const multipart = options.body instanceof FormData
  let requestBody: BodyInit | undefined

  if (options.body instanceof FormData) {
    requestBody = options.body
  } else if (options.body !== undefined) {
    requestBody = JSON.stringify(options.body)
  }

  const response = await fetch(ADMIN_ORGANISATIONS_ENDPOINT, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body === undefined || multipart
        ? {}
        : { 'Content-Type': 'application/json' }),
    },
    body: requestBody,
    signal: options.signal,
  })

  const body = await responseBody(response)
  if (!response.ok) {
    if (response.status === 413) {
      throw new AdminOrganisationsApiError(
        {
          code: 'CXE-FILE-001',
          error: 'The organisation images are too large to upload together. Use smaller images and try again.',
        },
        response.status,
      )
    }
    const error = body && typeof body === 'object'
      ? body as ApiErrorBody
      : missingResponseError(response.status)
    throw new AdminOrganisationsApiError(
      error,
      response.status,
    )
  }

  return body as T
}

async function organisationFormData(
  values: OrganisationFormValues,
  options: { id?: string; action?: string } = {},
): Promise<FormData> {
  const preparedValues = await prepareOrganisationImages(values)
  const { logo, banner, ...serializableValues } = preparedValues
  const form = new FormData()

  form.set('values', JSON.stringify(serializableValues))
  if (options.id) form.set('id', options.id)
  if (options.action) form.set('action', options.action)
  if (logo) form.set('logo', logo, logo.name)
  if (banner) form.set('banner', banner, banner.name)

  return form
}

export async function listManagedOrganisations(
  signal?: AbortSignal,
): Promise<OrganisationsResponse> {
  const response = await organisationsRequest<OrganisationsResponse>({ signal })
  return response
}

export async function createManagedOrganisation(
  values: CreateManagedOrganisationInput,
): Promise<ManagedOrganisation> {
  try {
    const response = await organisationsRequest<OrganisationResponse>({
      method: 'POST',
      body: await organisationFormData(values),
    })

    return response.organisation
  } catch (error) {
    if (error instanceof OrganisationImagePayloadError) {
      throw new AdminOrganisationsApiError(
        { code: error.code, error: error.message },
        413,
      )
    }
    throw error
  }
}

export async function updateManagedOrganisation(
  input: UpdateManagedOrganisationInput,
): Promise<ManagedOrganisation> {
  const { id, ...values } = input
  try {
    const response = await organisationsRequest<OrganisationResponse>({
      method: 'PATCH',
      body: await organisationFormData(values, { id, action: 'update' }),
    })

    return response.organisation
  } catch (error) {
    if (error instanceof OrganisationImagePayloadError) {
      throw new AdminOrganisationsApiError(
        { code: error.code, error: error.message },
        413,
      )
    }
    throw error
  }
}

async function setOrganisationStatus(
  id: string,
  action: 'activate' | 'deactivate',
): Promise<ManagedOrganisation> {
  const response = await organisationsRequest<OrganisationResponse>({
    method: 'PATCH',
    body: { id, action },
  })

  return response.organisation
}

export async function activateManagedOrganisation(
  id: string,
): Promise<ManagedOrganisation> {
  return setOrganisationStatus(id, 'activate')
}

export async function deactivateManagedOrganisation(
  id: string,
): Promise<ManagedOrganisation> {
  return setOrganisationStatus(id, 'deactivate')
}

export async function deleteManagedOrganisation(id: string): Promise<void> {
  await organisationsRequest<DeleteResponse>({
    method: 'DELETE',
    body: { id, action: 'delete' },
  })
}
