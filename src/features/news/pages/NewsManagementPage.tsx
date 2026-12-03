import { useMemo, useState } from 'react'
import { Building2, CalendarDays, Edit3, Megaphone, Plus, Trash2 } from 'lucide-react'

import { useToast } from '@/components/toastContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

import { useManagedNewsUpdates } from '../hooks/useManagedNewsUpdates'
import { useNewsOrganisations } from '../hooks/useNewsOrganisations'
import type { NewsUpdate, NewsUpdateFormValues } from '../types'

const EMPTY_FORM: NewsUpdateFormValues = {
  title: '', summary: '', body: '', published: false, organisationIds: [],
}

function formatDate(value: string | null) {
  if (!value) return 'Not published'
  return new Intl.DateTimeFormat('en-ZA', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value))
}

export default function NewsManagementPage() {
  const showToast = useToast()
  const organisations = useNewsOrganisations()
  const { updates, loading, saving, error, save, remove } = useManagedNewsUpdates()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<NewsUpdate | null>(null)
  const [form, setForm] = useState<NewsUpdateFormValues>(EMPTY_FORM)
  const [search, setSearch] = useState('')

  const organisationNames = useMemo(
    () => new Map(organisations.map((organisation) => [organisation.id, organisation.name])),
    [organisations],
  )
  const filteredOrganisations = useMemo(() => {
    const query = search.trim().toLowerCase()
    return organisations.filter((organisation) =>
      organisation.status !== 'inactive' && (!query || organisation.name.toLowerCase().includes(query)),
    )
  }, [organisations, search])

  function startCreate() {
    setEditing(null)
    setForm(EMPTY_FORM)
    setSearch('')
    setOpen(true)
  }

  function startEdit(update: NewsUpdate) {
    setEditing(update)
    setForm({
      title: update.title,
      summary: update.summary,
      body: update.body,
      published: update.published,
      organisationIds: update.organisationIds,
    })
    setSearch('')
    setOpen(true)
  }

  function toggleOrganisation(id: string) {
    setForm((current) => ({
      ...current,
      organisationIds: current.organisationIds.includes(id)
        ? current.organisationIds.filter((organisationId) => organisationId !== id)
        : [...current.organisationIds, id],
    }))
  }

  async function submit() {
    if (!form.title.trim() || !form.summary.trim() || !form.body.trim()) {
      showToast('Add a title, short description and full announcement.', 'error')
      return
    }
    if (form.organisationIds.length === 0) {
      showToast('Select at least one organisation.', 'error')
      return
    }
    try {
      await save(form, editing?.id || null)
      showToast(editing ? 'News update saved.' : 'News update created.')
      setOpen(false)
    } catch {
      // The shared error handler has already shown the support-coded toast.
    }
  }

  async function deleteUpdate(update: NewsUpdate) {
    if (!window.confirm(`Delete “${update.title}”? This cannot be undone.`)) return
    try {
      await remove(update.id)
      showToast('News update deleted.')
    } catch {
      // The shared error handler has already shown the support-coded toast.
    }
  }

  return (
    <div className="space-y-6 p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-bold tracking-[0.18em] text-[#1AAFA2] uppercase">Client portal content</div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[#0D1F3C]">News &amp; Updates</h1>
          <p className="mt-2 text-sm text-[#7A8DA5]">Publish organisation-specific announcements for client users.</p>
        </div>
        <Button onClick={startCreate} className="bg-[#1BBFB0] font-bold text-white hover:bg-[#16AFA1]"><Plus /> Create update</Button>
      </div>

      {error && <div className="rounded-xl border border-[#F1C7BE] bg-[#FFF4F1] px-4 py-3 text-sm text-[#A74432]">News updates could not be refreshed.</div>}

      <div className="overflow-hidden rounded-2xl border border-[#DFE6EE] bg-white shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
        {loading ? (
          <div className="space-y-3 p-6">{[1, 2, 3].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-[#F0F3F6]" />)}</div>
        ) : updates.length === 0 ? (
          <div className="py-16 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-[#E4F8F6] text-[#07877B]"><Megaphone /></div>
            <h2 className="mt-4 font-extrabold text-[#0D1F3C]">No news updates yet</h2>
            <p className="mt-2 text-sm text-[#7A8DA5]">Create the first announcement for a client organisation.</p>
          </div>
        ) : updates.map((update) => (
          <div key={update.id} className="flex flex-col gap-4 border-b border-[#E8EDF3] p-5 last:border-b-0 md:flex-row md:items-center">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-extrabold text-[#0D1F3C]">{update.title}</h2>
                <Badge className={update.published ? 'border-0 bg-[#DDF7F4] text-[#087B71]' : 'border-0 bg-[#EEF1F5] text-[#64758A]'}>{update.published ? 'Published' : 'Draft'}</Badge>
              </div>
              <p className="mt-1 line-clamp-1 text-sm text-[#667C96]">{update.summary}</p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#8A9BB0]">
                <span className="flex items-center gap-1"><CalendarDays className="size-3.5" />{formatDate(update.publishedAt)}</span>
                <span className="flex items-center gap-1"><Building2 className="size-3.5" />{update.organisationIds.map((id) => organisationNames.get(id) || 'Unknown organisation').join(', ')}</span>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" onClick={() => startEdit(update)}><Edit3 /> Edit</Button>
              <Button variant="outline" onClick={() => void deleteUpdate(update)} className="text-[#B4533C] hover:text-[#963E2D]"><Trash2 /> Delete</Button>
            </div>
          </div>
        ))}
      </div>

      <Dialog open={open} onOpenChange={(nextOpen) => { if (!saving) setOpen(nextOpen) }}>
        <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-0 sm:max-w-3xl">
          <DialogHeader className="border-b border-[#E8EDF3] px-7 py-6 pr-14">
            <DialogTitle className="text-xl font-extrabold text-[#0D1F3C]">{editing ? 'Edit news update' : 'Create news update'}</DialogTitle>
            <DialogDescription>Choose the organisations that should see this announcement.</DialogDescription>
          </DialogHeader>
          <div className="space-y-5 px-7 py-6">
            <div><Label htmlFor="news-title">Heading</Label><Input id="news-title" maxLength={160} value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} className="mt-2" /></div>
            <div><Label htmlFor="news-summary">Short description</Label><textarea id="news-summary" maxLength={500} rows={3} value={form.summary} onChange={(event) => setForm((current) => ({ ...current, summary: event.target.value }))} className="mt-2 w-full rounded-lg border border-[#DCE4EE] px-3 py-2 text-sm outline-none focus:border-[#1BBFB0] focus:ring-3 focus:ring-[#1BBFB0]/15" /></div>
            <div><Label htmlFor="news-body">Full announcement</Label><textarea id="news-body" maxLength={20000} rows={8} value={form.body} onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))} className="mt-2 w-full rounded-lg border border-[#DCE4EE] px-3 py-2 text-sm leading-6 outline-none focus:border-[#1BBFB0] focus:ring-3 focus:ring-[#1BBFB0]/15" /></div>

            <div className="rounded-xl border border-[#DFE6EE] bg-[#F8FAFC] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><Label>Visible to organisations</Label><p className="mt-1 text-xs text-[#8A9BB0]">{form.organisationIds.length} selected</p></div>
                <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find an organisation" className="h-9 w-full bg-white sm:w-64" />
              </div>
              <div className="mt-3 max-h-48 space-y-1 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white p-2">
                {filteredOrganisations.map((organisation) => (
                  <label key={organisation.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-[#F3F7FA]">
                    <input type="checkbox" checked={form.organisationIds.includes(organisation.id)} onChange={() => toggleOrganisation(organisation.id)} className="size-4 accent-[#1BBFB0]" />
                    <span className="font-medium text-[#314966]">{organisation.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[#DFE6EE] px-4 py-3">
              <div><div className="font-bold text-[#0D1F3C]">Publish update</div><p className="mt-1 text-xs text-[#8A9BB0]">Drafts are hidden from client users.</p></div>
              <Switch checked={form.published} onCheckedChange={(published) => setForm((current) => ({ ...current, published }))} />
            </div>
          </div>
          <DialogFooter className="border-t border-[#E8EDF3] px-7 py-5">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={() => void submit()} disabled={saving} className="bg-[#1BBFB0] font-bold text-white hover:bg-[#16AFA1]">{saving ? 'Saving…' : editing ? 'Save changes' : 'Create update'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
