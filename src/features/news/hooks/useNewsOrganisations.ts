import { useEffect, useState } from 'react'

import { reportClientError } from '@/lib/errors/normaliseClientError'
import supabase from '@/lib/supabaseClient'

export type NewsOrganisation = {
  id: string
  name: string
  status: string
}

export function useNewsOrganisations(enabled = true) {
  const [organisations, setOrganisations] = useState<NewsOrganisation[]>([])

  useEffect(() => {
    if (!enabled) {
      setOrganisations([])
      return
    }
    let active = true

    async function load() {
      const { data, error } = await supabase
        .from('organisations')
        .select('id, name, status')
        .order('name')
      if (!active) return
      if (error) {
        setOrganisations([])
        reportClientError(error, 'Organisation audiences could not be loaded.')
        return
      }
      setOrganisations((data || []).map((organisation) => ({
        id: organisation.id,
        name: organisation.name,
        status: organisation.status || 'inactive',
      })))
    }

    void load()
    return () => { active = false }
  }, [enabled])

  return organisations
}
