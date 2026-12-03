import { useState } from 'react'
import { Edit3, MessageSquareText, Plus, Trash2 } from 'lucide-react'

import { useToast } from '@/components/toastContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useManagedResultThemes, type ManagedResultTheme } from '@/features/client/hooks/useManagedResultThemes'

const EMPTY = { theme: '', summary: '', published: false, sortOrder: 0 }

export default function ResultThemeManager({ surveyId, surveyTitle }: { surveyId: string | null; surveyTitle?: string | null }) {
  const showToast = useToast()
  const { themes, loading, saving, save, remove } = useManagedResultThemes(surveyId)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<ManagedResultTheme | null>(null)
  const [form, setForm] = useState(EMPTY)
  if (!surveyId) return null

  function create() { setEditing(null); setForm(EMPTY); setOpen(true) }
  function edit(item: ManagedResultTheme) { setEditing(item); setForm({ theme: item.theme, summary: item.summary, published: item.published, sortOrder: item.sortOrder }); setOpen(true) }
  async function submit() {
    if (!form.theme.trim() || !form.summary.trim()) { showToast('Add a theme name and approved summary.', 'error'); return }
    if (await save({ id: editing?.id, ...form })) { setOpen(false); showToast(form.published ? 'Published result theme saved.' : 'Draft result theme saved.') }
  }
  async function deleteTheme(item: ManagedResultTheme) {
    if (window.confirm(`Delete the theme “${item.theme}”?`) && await remove(item.id)) showToast('Result theme deleted.')
  }

  return <>
    <Card className="mb-6 w-full items-stretch border-[#DCE5EF]">
      <CardHeader className="flex w-full flex-row items-center justify-between gap-4 border-b border-[#E8EDF3]">
        <div className="min-w-0"><CardTitle className="text-xl text-[#0D1F3C]">Client result themes</CardTitle><p className="mt-1 text-sm leading-6 text-[#7A8DA5]">Curate aggregate summaries for {surveyTitle || 'this survey'}. Only published summaries appear in the client portal.</p></div>
        <Button onClick={create} className="shrink-0 bg-[#1BBFB0] hover:bg-[#16AFA1]"><Plus className="size-4" />Add theme</Button>
      </CardHeader>
      <CardContent className="w-full p-5">{loading ? <div className="h-20 animate-pulse rounded-xl bg-[#F1F5F8]" /> : themes.length === 0 ? <div className="w-full rounded-xl border border-dashed border-[#CBD8E5] py-10 text-center"><MessageSquareText className="mx-auto size-8 text-[#7A8DA5]" /><p className="mt-2 text-sm text-[#7A8DA5]">No curated themes yet.</p></div> : <div className="grid w-full gap-3 md:grid-cols-2">{themes.map((item) => <article key={item.id} className="rounded-xl border border-[#DFE7EF] p-4"><div className="flex items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-extrabold text-[#0D1F3C]">{item.theme}</h3><Badge variant="outline" className={item.published ? 'border-[#A9E1DB] bg-[#F3FCFB] text-[#07877B]' : ''}>{item.published ? 'Published' : 'Draft'}</Badge></div><p className="mt-2 text-sm leading-6 text-[#526A88]">{item.summary}</p></div><div className="flex"><Button size="icon-sm" variant="ghost" onClick={() => edit(item)} aria-label={`Edit ${item.theme}`}><Edit3 /></Button><Button size="icon-sm" variant="ghost" onClick={() => void deleteTheme(item)} aria-label={`Delete ${item.theme}`} className="text-[#B4533C]"><Trash2 /></Button></div></div></article>)}</div>}</CardContent>
    </Card>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="sm:max-w-xl"><DialogHeader><DialogTitle>{editing ? 'Edit result theme' : 'Add result theme'}</DialogTitle><DialogDescription>Write a de-identified aggregate summary suitable for client publication. Do not paste raw comments or names.</DialogDescription></DialogHeader><div className="space-y-4"><div><Label htmlFor="theme-name">Theme</Label><Input id="theme-name" className="mt-1" value={form.theme} onChange={(event) => setForm({ ...form, theme: event.target.value })} maxLength={160} /></div><div><Label htmlFor="theme-summary">Approved summary</Label><textarea id="theme-summary" className="mt-1 min-h-32 w-full rounded-md border border-input bg-white px-3 py-2 text-sm outline-none focus:ring-3 focus:ring-[#1BBFB0]/20" value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} maxLength={2000} /></div><div><Label htmlFor="theme-order">Display order</Label><Input id="theme-order" className="mt-1" type="number" min="0" value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: Math.max(0, Number(event.target.value) || 0) })} /></div><div className="flex items-center justify-between rounded-lg bg-[#F4F8FB] p-3"><div><Label htmlFor="theme-published">Publish to clients</Label><p className="text-xs text-[#7A8DA5]">Drafts remain staff-only.</p></div><Switch id="theme-published" checked={form.published} onCheckedChange={(published) => setForm({ ...form, published })} /></div></div><DialogFooter showCloseButton><Button onClick={() => void submit()} disabled={saving}>{saving ? 'Saving…' : 'Save theme'}</Button></DialogFooter></DialogContent></Dialog>
  </>
}
