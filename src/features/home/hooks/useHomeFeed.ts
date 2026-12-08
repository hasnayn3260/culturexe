import { useCallback, useEffect, useMemo, useState } from 'react'

import supabase from '@/lib/supabaseClient'

import type { HomeFeedItem } from '../types'

function message(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Notifications could not be loaded.'
}

export function useHomeFeed(enabled = true) {
  const [items, setItems] = useState<HomeFeedItem[]>([])
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async (silent = false) => {
    if (!enabled) return
    if (!silent) setLoading(true)
    const { data, error: feedError } = await supabase.rpc('list_my_home_feed')
    if (feedError) {
      setError(message(feedError))
    } else {
      setItems((data || []) as HomeFeedItem[])
      setError(null)
    }
    if (!silent) setLoading(false)
  }, [enabled])

  useEffect(() => {
    if (!enabled) return undefined
    void refresh()
    const timer = window.setInterval(() => void refresh(true), 60_000)
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refresh(true)
    }
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [enabled, refresh])

  const markRead = useCallback(async (notificationKey: string) => {
    setItems((current) => current.map((item) => (
      item.notification_key === notificationKey ? { ...item, is_read: true } : item
    )))
    const { error: readError } = await supabase.rpc('mark_home_notification_read', {
      p_notification_key: notificationKey,
    })
    if (readError) {
      await refresh(true)
      throw readError
    }
  }, [refresh])

  const markAllRead = useCallback(async () => {
    setItems((current) => current.map((item) => ({ ...item, is_read: true })))
    const { error: readError } = await supabase.rpc('mark_all_home_notifications_read')
    if (readError) {
      await refresh(true)
      throw readError
    }
  }, [refresh])

  const unreadCount = useMemo(() => items.filter((item) => !item.is_read).length, [items])

  return { items, loading, error, unreadCount, refresh, markRead, markAllRead }
}
