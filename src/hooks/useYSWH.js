import supabase from '../lib/supabaseClient'
import { useScopedRequest } from './useScopedRequest'

const EMPTY_ITEMS = []

async function readItems(orgId, signal) {
  return supabase.from('yswh_items').select('*')
    .eq('org_id', orgId).order('created_at', { ascending: false }).abortSignal(signal)
}

export function useYSWH(orgId) {
  const { data: items, loading, error, refetch } = useScopedRequest(readItems, {
    scope: orgId,
    enabled: Boolean(orgId),
    emptyData: EMPTY_ITEMS,
    errorMessage: 'Survey data could not be loaded.',
  })

  async function createItem(data) {
    const { error: err } = await supabase
      .from('yswh_items')
      .insert({ ...data, org_id: orgId })
    if (err) throw err
    await refetch()
  }

  async function updateItem(id, updates) {
    const { error: err } = await supabase
      .from('yswh_items')
      .update(updates)
      .eq('id', id)
    if (err) throw err
    await refetch()
  }

  return { items, loading, error, createItem, updateItem, refetch }
}
