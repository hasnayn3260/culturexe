import { useCallback, useEffect, useState } from 'react'

import { reportClientError } from '@/lib/errors/normaliseClientError'
import supabase from '@/lib/supabaseClient'

export type ManagedResultTheme = {
  id: string
  theme: string
  summary: string
  published: boolean
  sortOrder: number
}

type ThemeRow = { id: string; theme: string; summary: string; published: boolean; sort_order: number }

export function useManagedResultThemes(surveyId: string | null) {
  const [themes, setThemes] = useState<ManagedResultTheme[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  const refetch = useCallback(async () => {
    if (!surveyId) { setThemes([]); return }
    setLoading(true)
    const { data, error } = await supabase.from('survey_result_themes').select('id,theme,summary,published,sort_order').eq('survey_id', surveyId).order('sort_order').order('theme')
    if (error) reportClientError(error, 'Result themes could not be loaded.')
    else setThemes(((data || []) as ThemeRow[]).map((row) => ({ id: row.id, theme: row.theme, summary: row.summary, published: row.published, sortOrder: row.sort_order })))
    setLoading(false)
  }, [surveyId])

  useEffect(() => { void refetch() }, [refetch])

  async function save(value: Omit<ManagedResultTheme, 'id'> & { id?: string }) {
    if (!surveyId) return false
    setSaving(true)
    const { error } = await supabase.rpc('save_survey_result_theme', {
      p_id: value.id || null,
      p_survey_id: surveyId,
      p_theme: value.theme,
      p_summary: value.summary,
      p_published: value.published,
      p_sort_order: value.sortOrder,
    })
    setSaving(false)
    if (error) { reportClientError(error, 'The result theme could not be saved.'); return false }
    await refetch()
    return true
  }

  async function remove(id: string) {
    const { error } = await supabase.from('survey_result_themes').delete().eq('id', id)
    if (error) { reportClientError(error, 'The result theme could not be deleted.'); return false }
    await refetch()
    return true
  }

  return { themes, loading, saving, save, remove }
}
