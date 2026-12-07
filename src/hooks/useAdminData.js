import { useState, useEffect, useCallback } from 'react'
import supabase from '../lib/supabaseClient'
import { reportClientError } from '../lib/errors/normaliseClientError'

export function useAdminData() {
  const [users, setUsers]       = useState([])
  const [organisations, setOrgs] = useState([])
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState(null)

  const fetchUsers = useCallback(async () => {
    // Try with org join first; fall back to plain select if join fails
    const { data, error: err } = await supabase
      .from('profiles')
      // organisations now also references its owner profile. Select the
      // profile's organisation through the intended FK explicitly so
      // PostgREST never has to guess between the two relationships.
      .select('*, organisations!profiles_org_id_fkey(id, name)')
      .order('created_at', { ascending: false })

    if (err) {
      const { data: plain, error: err2 } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
      if (err2) throw new Error(err2.message)
      return plain || []
    }

    return (data || []).map(u => ({
      ...u,
      org_name: u.organisations?.name || null,
    }))
  }, [])

  const fetchOrgs = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('organisations')
      .select('id, name')
      .order('name')
    if (err) throw new Error(err.message)
    return data || []
  }, [])

  const refetchUsers = useCallback(async () => {
    const nextUsers = await fetchUsers()
    setUsers(nextUsers)
    return nextUsers
  }, [fetchUsers])

  const refetchOrgs = useCallback(async () => {
    const nextOrganisations = await fetchOrgs()
    setOrgs(nextOrganisations)
    return nextOrganisations
  }, [fetchOrgs])

  useEffect(() => {
    let cancelled = false

    Promise.all([fetchUsers(), fetchOrgs()])
      .then(([nextUsers, nextOrganisations]) => {
        if (cancelled) return
        setUsers(nextUsers)
        setOrgs(nextOrganisations)
      })
      .catch(e => {
        if (!cancelled) setError(reportClientError(e, 'Administration data could not be loaded.'))
      })
      .finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  }, [fetchUsers, fetchOrgs])

  async function createUser(userData) {
    const { data: { session } } = await supabase.auth.getSession()

    const response = await fetch(
      import.meta.env.VITE_SUPABASE_URL + '/functions/v1/create-user',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + session.access_token,
        },
        body: JSON.stringify(userData),
      }
    )

    const result = await response.json()
    if (!response.ok) throw new Error(result.error)
    await refetchUsers()
    return result
  }

  async function updateUser(id, updates) {
    const { error: err } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', id)
    if (err) throw new Error(err.message)
    await refetchUsers()
  }

  async function deactivateUser(id) {
    await updateUser(id, { active: false })
  }

  return {
    users,
    organisations,
    loading,
    error,
    createUser,
    updateUser,
    deactivateUser,
    refetchUsers,
    refetchOrgs,
  }
}
