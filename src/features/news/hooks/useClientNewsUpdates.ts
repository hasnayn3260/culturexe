import { useCallback, useEffect, useMemo, useState } from 'react'

import { reportClientError } from '@/lib/errors/normaliseClientError'
import supabase from '@/lib/supabaseClient'

import type { NewsUpdate } from '../types'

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

export function useClientNewsUpdates(
  userId?: string | null,
  organisationId?: string | null,
) {
  const enabled = Boolean(userId && organisationId)
  const [updates, setUpdates] = useState<NewsUpdate[]>([])
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    if (!userId || !organisationId) {
      setUpdates([])
      setLoading(false)
      setError(null)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const { data: targets, error: targetError } = await supabase
        .from('news_update_organisations')
        .select('news_update_id')
        .eq('organisation_id', organisationId)
      if (targetError) throw targetError

      const updateIds = [...new Set((targets || []).map((row) => row.news_update_id))]
      if (updateIds.length === 0) {
        setUpdates([])
        return
      }

      const [{ data: news, error: newsError }, { data: views, error: viewError }] =
        await Promise.all([
          supabase
            .from('news_updates')
            .select('id, title, summary, body, published, published_at, created_at, updated_at')
            .in('id', updateIds)
            .eq('published', true)
            .lte('published_at', new Date().toISOString())
            .order('published_at', { ascending: false }),
          supabase
            .from('news_update_views')
            .select('news_update_id, viewed_at')
            .eq('user_id', userId)
            .in('news_update_id', updateIds),
        ])
      if (newsError) throw newsError
      if (viewError) throw viewError

      const viewedAt = new Map(
        (views || []).map((view) => [view.news_update_id, view.viewed_at]),
      )
      setUpdates(((news || []) as NewsRow[]).map((row) => ({
        id: row.id,
        title: row.title,
        summary: row.summary,
        body: row.body,
        published: row.published,
        publishedAt: row.published_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        organisationIds: [organisationId],
        viewedAt: viewedAt.get(row.id) || null,
      })))
    } catch (requestError) {
      setUpdates([])
      setError(reportClientError(requestError, 'News and updates could not be loaded.'))
    } finally {
      setLoading(false)
    }
  }, [organisationId, userId])

  useEffect(() => {
    void refetch()
  }, [refetch])

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refetch()
    }
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [refetch])

  const markViewed = useCallback(async (newsUpdateId: string) => {
    if (!userId) return
    const viewedAt = new Date().toISOString()
    setUpdates((current) => current.map((item) =>
      item.id === newsUpdateId ? { ...item, viewedAt } : item,
    ))
    const { error: viewError } = await supabase
      .from('news_update_views')
      .upsert({
        news_update_id: newsUpdateId,
        user_id: userId,
        viewed_at: viewedAt,
      }, { onConflict: 'news_update_id,user_id' })
    if (viewError) {
      setUpdates((current) => current.map((item) =>
        item.id === newsUpdateId ? { ...item, viewedAt: null } : item,
      ))
      reportClientError(viewError, 'The update could not be marked as read.')
      return
    }
  }, [userId])

  const unreadCount = useMemo(
    () => updates.filter((item) => !item.viewedAt).length,
    [updates],
  )

  return { updates, unreadCount, loading, error, refetch, markViewed }
}
