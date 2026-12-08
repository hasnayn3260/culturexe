import { useEffect, useRef, useState } from 'react'
import { Bell, CalendarDays, ChevronRight, Newspaper } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

import type { NewsUpdate } from '../types'

type ClientNewsUpdatesPageProps = {
  updates: NewsUpdate[]
  loading: boolean
  error: string | null
  onView: (id: string) => Promise<void> | void
  previewMode?: boolean
  initialUpdateId?: string | null
}

function formatPublished(value: string | null) {
  if (!value) return 'Not published'
  return new Intl.DateTimeFormat('en-ZA', {
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value))
}

export default function ClientNewsUpdatesPage({
  updates,
  loading,
  error,
  onView,
  previewMode = false,
  initialUpdateId = null,
}: ClientNewsUpdatesPageProps) {
  const [selected, setSelected] = useState<NewsUpdate | null>(null)
  const openedFromNotificationRef = useRef<string | null>(null)

  useEffect(() => {
    if (!initialUpdateId || openedFromNotificationRef.current === initialUpdateId) return
    const update = updates.find((item) => item.id === initialUpdateId)
    if (!update) return
    openedFromNotificationRef.current = initialUpdateId
    setSelected(update)
    if (!previewMode && !update.viewedAt) void onView(update.id)
  }, [initialUpdateId, onView, previewMode, updates])

  function openUpdate(update: NewsUpdate) {
    setSelected(update)
    if (!previewMode && !update.viewedAt) void onView(update.id)
  }

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#0D1F3C_0%,#12395A_58%,#0B716B_100%)] px-7 py-8 text-white shadow-[0_14px_36px_rgba(13,31,60,0.14)] sm:px-9">
        <p className="text-xs font-bold tracking-[0.18em] text-[#75E4DA] uppercase">Client portal</p>
        <h1 className="mt-3 font-['Plus_Jakarta_Sans'] text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl">News &amp; Updates</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white/65">
          Announcements, activities and assessment information for your organisation.
        </p>
      </section>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((item) => <div key={item} className="h-32 animate-pulse rounded-2xl bg-white" />)}
        </div>
      ) : updates.length === 0 ? (
        <Card className="border-[#DFE6EE] shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
          <CardContent className="py-14 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-[#EEF5FB] text-[#2A78B5]"><Newspaper /></div>
            <h2 className="mt-4 text-lg font-extrabold text-[#0D1F3C]">No updates published yet</h2>
            <p className="mt-2 text-sm text-[#7A8DA5]">New announcements for your organisation will appear here.</p>
            {error && <p className="mt-3 text-xs text-[#B4533C]">The latest updates could not be refreshed.</p>}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {updates.map((update) => (
            <button
              key={update.id}
              type="button"
              onClick={() => openUpdate(update)}
              className="group flex w-full items-start gap-4 rounded-2xl border border-[#DFE6EE] bg-white p-5 text-left shadow-[0_8px_24px_rgba(13,31,60,0.04)] transition hover:-translate-y-0.5 hover:border-[#B9DCD8] hover:shadow-[0_12px_28px_rgba(13,31,60,0.08)]"
            >
              <div className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${update.viewedAt ? 'bg-[#F0F3F6] text-[#6D819A]' : 'bg-[#E4F8F6] text-[#07877B]'}`}>
                {update.viewedAt ? <Newspaper className="size-5" /> : <Bell className="size-5" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-extrabold text-[#0D1F3C]">{update.title}</h2>
                  {!previewMode && !update.viewedAt && <Badge className="border-0 bg-[#DDF7F4] text-[#087B71]">New</Badge>}
                </div>
                <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-[#667C96]">{update.summary}</p>
                <div className="mt-3 flex items-center gap-1.5 text-xs font-medium text-[#8A9BB0]">
                  <CalendarDays className="size-3.5" /> {formatPublished(update.publishedAt)}
                </div>
              </div>
              <ChevronRight className="mt-2 size-5 shrink-0 text-[#A4B2C3] transition group-hover:translate-x-0.5 group-hover:text-[#07877B]" />
            </button>
          ))}
        </div>
      )}

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null) }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-0 sm:max-w-2xl">
          {selected && (
            <>
              <DialogHeader className="border-b border-[#E8EDF3] px-7 py-6 pr-14">
                <div className="mb-3 flex items-center gap-2 text-xs font-bold text-[#7A8DA5]">
                  <CalendarDays className="size-4" /> {formatPublished(selected.publishedAt)}
                </div>
                <DialogTitle className="text-2xl font-extrabold tracking-[-0.03em] text-[#0D1F3C]">{selected.title}</DialogTitle>
                <DialogDescription className="mt-2 text-sm leading-6 text-[#667C96]">{selected.summary}</DialogDescription>
              </DialogHeader>
              <div className="whitespace-pre-wrap px-7 py-6 text-sm leading-7 text-[#314966]">{selected.body}</div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
