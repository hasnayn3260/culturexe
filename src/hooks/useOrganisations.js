import supabase from '../lib/supabaseClient'
import { useScopedRequest } from './useScopedRequest'

const EMPTY_ORGANISATIONS = []

async function readOrganisations(_scope, signal) {
  return supabase.from('organisations').select('*')
    .order('created_at', { ascending: false }).abortSignal(signal)
}

export function useOrganisations() {
  const { data: organisations, loading, error, refetch } = useScopedRequest(readOrganisations, {
    emptyData: EMPTY_ORGANISATIONS,
    errorMessage: 'Organisations could not be loaded.',
  })

  async function createOrganisation({ name, industry, employee_count, country, contact_name, contact_email, website, ...rest }) {
    const payload = {
      name,
      ...(industry        !== undefined ? { industry }        : {}),
      ...(employee_count  !== undefined ? { employee_count: employee_count ? parseInt(employee_count) : null } : {}),
      ...(country         !== undefined ? { country }         : {}),
      ...(contact_name    !== undefined ? { contact_name }    : {}),
      ...(contact_email   !== undefined ? { contact_email }   : {}),
      ...(website         !== undefined ? { website }         : {}),
      ...rest,
    }
    const { error: err } = await supabase
      .from('organisations')
      .insert(payload)
    if (err) throw err
    await refetch()
  }

  async function updateOrganisation(id, updates) {
    const { error: err } = await supabase
      .from('organisations')
      .update(updates)
      .eq('id', id)
    if (err) throw err
    await refetch()
  }

  return { organisations, loading, error, createOrganisation, updateOrganisation, refetch }
}
