import {
  Bell,
  Bug,
  CalendarClock,
  CheckCheck,
  ChevronRight,
  Lightbulb,
  LoaderCircle,
  MessageSquareText,
  Newspaper,
  RefreshCw,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

import { useHomeFeed } from '../hooks/useHomeFeed'
import type { HomeFeedDestination, HomeFeedItem } from '../types'

type HomeNotificationFeedProps = {
  enabled?: boolean
  onNavigate: (destination: HomeFeedDestination) => void
  maxItems?: number
  emptyTitle?: string
  emptyMessage?: string
}

const ICONS = {
  comment: MessageSquareText,
  issue: Bug,
  feature: Lightbulb,
  news: Newspaper,
  deadline: CalendarClock,
}

function formatDate(value: string | null) {
  if (!value) return ''
  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value))
}

function rowLabel(item: HomeFeedItem) {
  return item.due_at ? `Due ${formatDate(item.due_at)}` : formatDate(item.occurred_at)
}

export default function HomeNotificationFeed({
  enabled = true,
  onNavigate,
  maxItems = 5,
  emptyTitle = 'You are all caught up.',
  emptyMessage = 'New comments, news and deadlines will appear here.',
}: HomeNotificationFeedProps) {
  const { items, loading, error, unreadCount, refresh, markRead, markAllRead } = useHomeFeed(enabled)
  const visibleItems = items
  const visibleRowCount = Math.max(1, Math.min(maxItems, 5))

  async function open(item: HomeFeedItem) {
    if (!item.is_read) await markRead(item.notification_key)
    onNavigate(item)
  }

  return (
    <Card className="overflow-hidden border-[#DCE5EF] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
      <div className="flex w-full min-w-0 items-center justify-between gap-3 border-b border-[#E8EDF3] px-4 py-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#EAF9F6] text-[#087C72]"><Bell className="size-5" /></span>
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 whitespace-nowrap text-base font-extrabold text-[#0D1F3C] sm:text-lg">
              Notifications
              <span className="rounded-full bg-[#EDF2F7] px-2 py-0.5 text-xs text-[#526A88]">{unreadCount}</span>
            </h2>
            <p className="mt-1 hidden truncate text-sm text-[#7A8DA5] lg:block">Comments, updates and deadlines requiring your attention.</p>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="outline" size="icon-sm" aria-label="Refresh notifications" title="Refresh notifications" onClick={() => void refresh()} disabled={loading || !enabled}>
            <RefreshCw className={loading ? 'animate-spin' : ''} />
          </Button>
          <Button type="button" variant="outline" size="sm" className="whitespace-nowrap" aria-label="Mark all notifications as read" onClick={() => void markAllRead()} disabled={unreadCount === 0 || !enabled}>
            <CheckCheck className="sm:hidden" /><span className="hidden sm:inline">Mark all read</span>
          </Button>
        </div>
      </div>
      <CardContent className="p-0">
        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2 px-5 py-12 text-sm text-[#7A8DA5]"><LoaderCircle className="animate-spin" /> Loading notifications…</div>
        ) : error && items.length === 0 ? (
          <div className="m-5 rounded-xl border border-[#FFD2C8] bg-[#FFF3F0] p-4 text-sm text-[#A44732]">{error}</div>
        ) : visibleItems.length === 0 ? (
          <div className="px-5 py-12 text-center"><Bell className="mx-auto size-7 text-[#9AABBE]" /><p className="mt-3 font-semibold text-[#314966]">{emptyTitle}</p><p className="mt-1 text-sm text-[#8295AC]">{emptyMessage}</p></div>
        ) : (
          <div
            className="divide-y divide-[#E8EDF3] overflow-y-auto overscroll-contain"
            style={{ maxHeight: `${visibleRowCount * 92}px` }}
          >
            {visibleItems.map((item) => {
              const Icon = ICONS[item.kind] || Bell
              return (
                <button
                  key={item.notification_key}
                  type="button"
                  onClick={() => void open(item)}
                  className={`flex w-full items-center gap-4 px-5 py-4 text-left transition hover:bg-[#F6FAFC] ${item.is_read ? 'bg-white' : 'bg-[#F3FCFB]'}`}
                >
                  <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${item.priority === 'urgent' ? 'bg-[#FFF0EE] text-[#B44A37]' : item.kind === 'feature' ? 'bg-[#FFF7E8] text-[#A66C0C]' : 'bg-[#EAF4FB] text-[#2479AF]'}`}><Icon className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#0D1F3C]">{item.title}</span>
                      {!item.is_read && <span className="size-2 rounded-full bg-[#1BBFB0]" aria-label="Unread" />}
                    </span>
                    <span className="mt-1 block line-clamp-2 text-sm leading-5 text-[#526A88]">{item.message}</span>
                    <span className={`mt-1.5 block text-xs ${item.due_at && item.priority === 'urgent' ? 'font-bold text-[#B44A37]' : 'text-[#8A9BB0]'}`}>{rowLabel(item)}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-[#9AABBE]" />
                </button>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
