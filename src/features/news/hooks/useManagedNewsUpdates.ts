import { useCallback, useEffect, useState } from 'react'

import { reportClientError } from '@/lib/errors/normaliseClientError'
import supabase from '@/lib/supabaseClient'

import type { NewsUpdate, NewsUpdateFormValues } from '../types'

type NewsRow = {
  id: string
  title: string
  summary: string
  body: string
  published: boolean
  published_at: string | null
  created_at: string
  updated_at: string
}

export function useManagedNewsUpdates() {
  const [updates, setUpdates] = useState<NewsUpdate[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [{ data: news, error: newsError }, { data: targets, error: targetError }] =
        await Promise.all([
          supabase
            .from('news_updates')
            .select('id, title, summary, body, published, published_at, created_at, updated_at')
            .order('created_at', { ascending: false }),
          supabase
            .from('news_update_organisations')
            .select('news_update_id, organisation_id'),
        ])
      if (newsError) throw newsError
      if (targetError) throw targetError

      const organisationsByUpdate = new Map<string, string[]>()
      for (const target of targets || []) {
        const current = organisationsByUpdate.get(target.news_update_id) || []
        current.push(target.organisation_id)
        organisationsByUpdate.set(target.news_update_id, current)
      }
      setUpdates(((news || []) as NewsRow[]).map((row) => ({
        id: row.id,
        title: row.title,
        summary: row.summary,
        body: row.body,
        published: row.published,
        publishedAt: row.published_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        organisationIds: organisationsByUpdate.get(row.id) || [],
        viewedAt: null,
      })))
    } catch (requestError) {
      setError(reportClientError(requestError, 'News updates could not be loaded.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refetch()
  }, [refetch])

  const save = useCallback(async (
    values: NewsUpdateFormValues,
    id: string | null = null,
  ) => {
    setSaving(true)
    try {
      const { error: saveError } = await supabase.rpc('save_news_update', {
        p_id: id,
        p_title: values.title,
        p_summary: values.summary,
        p_body: values.body,
        p_published: values.published,
        p_organisation_ids: values.organisationIds,
      })
      if (saveError) throw saveError
      await refetch()
    } catch (requestError) {
      throw new Error(reportClientError(requestError, 'The news update could not be saved.'))
    } finally {
      setSaving(false)
    }
  }, [refetch])

  const remove = useCallback(async (id: string) => {
    setSaving(true)
    try {
      const { error: deleteError } = await supabase
        .from('news_updates')
        .delete()
        .eq('id', id)
      if (deleteError) throw deleteError
      setUpdates((current) => current.filter((item) => item.id !== id))
    } catch (requestError) {
      throw new Error(reportClientError(requestError, 'The news update could not be deleted.'))
    } finally {
      setSaving(false)
    }
  }, [])

  return { updates, loading, saving, error, refetch, save, remove }
}
