import { useMemo, useState } from 'react'
import { BriefcaseBusiness, Building2, CircleOff, ListChecks, Plus, RotateCcw } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAdminData } from '@/hooks/useAdminData'
import { reportClientError } from '@/lib/errors/normaliseClientError'
import { useControlLists } from '../hooks/useControlLists'
import type { ControlListKind } from '../types'

export default function ControlListManagementPage() {
  const { organisations } = useAdminData()
  const [organisationId, setOrganisationId] = useState('')
  const selectedId = organisationId || organisations[0]?.id || ''
  const { byKind, loading, error, add, update } = useControlLists(selectedId)
  const [kind, setKind] = useState<ControlListKind>('department')
  const [query, setQuery] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const items = useMemo(() => byKind[kind].filter((item) => item.value.toLowerCase().includes(query.trim().toLowerCase())), [byKind, kind, query])
  async function create() {
    if (!draft.trim()) return
    setSaving(true)
    setActionError(null)
    try {
      await add(kind, draft.trim())
      setDraft('')
      setAddOpen(false)
    } catch (cause) {
      setActionError(reportClientError(cause, 'Could not add this control-list value.'))
    } finally {
      setSaving(false)
    }
  }

  async function toggleValue(id: string, active: boolean) {
    setActionError(null)
    try {
      await update(id, { active })
    } catch (cause) {
      setActionError(reportClientError(cause, 'Could not update this control-list value.'))
    }
  }

  return <section className="space-y-5 p-5 md:p-7">
    <div><div className="text-xs font-bold uppercase tracking-[0.16em] text-[#1BBFB0]">Configuration</div><h1 className="mt-1 text-3xl font-extrabold text-[#0D1F3C]">Control lists</h1><p className="mt-1 text-sm text-[#7C8EA5]">Manage approved departments and job titles for each organisation.</p></div>
    <div className="rounded-2xl border border-[#DFE6EE] bg-white p-5"><Label htmlFor="control-list-organisation" className="mb-2">Organisation</Label><select id="control-list-organisation" value={selectedId} onChange={(event) => setOrganisationId(event.target.value)} className="h-10 w-full max-w-xl rounded-[10px] border border-[#DCE4EE] bg-white px-3 text-sm">{organisations.map((organisation) => <option key={organisation.id} value={organisation.id}>{organisation.name}</option>)}</select></div>
    {(error || actionError) && <Alert variant="destructive"><AlertDescription>{error || actionError}</AlertDescription></Alert>}
    <div className="rounded-2xl border border-[#DFE6EE] bg-white p-4">
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F3F6FA] p-1"><button type="button" onClick={() => setKind('department')} className={`flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold ${kind === 'department' ? 'bg-white text-[#0D1F3C] shadow-sm' : 'text-[#71839A]'}`}><Building2 className="size-4" />Departments ({byKind.department.length})</button><button type="button" onClick={() => setKind('job_title')} className={`flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold ${kind === 'job_title' ? 'bg-white text-[#0D1F3C] shadow-sm' : 'text-[#71839A]'}`}><BriefcaseBusiness className="size-4" />Job titles ({byKind.job_title.length})</button></div>
      <div className="mt-4 flex gap-3"><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${kind === 'department' ? 'departments' : 'job titles'}`} /><Button onClick={() => setAddOpen(true)} disabled={!selectedId}><Plus />Add</Button></div>
      <div className="mt-4 divide-y rounded-xl border">{loading ? <p className="p-5 text-sm text-[#8A9BB0]">Loading…</p> : items.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3"><div className="flex items-center gap-3">{item.active ? <ListChecks className="size-4 text-[#0A8A7E]" /> : <CircleOff className="size-4 text-[#8A9BB0]" />}<span className={item.active ? 'text-[#0D1F3C]' : 'text-[#8A9BB0] line-through'}>{item.value}</span></div><Button variant="outline" size="sm" onClick={() => void toggleValue(item.id, !item.active)}>{item.active ? 'Archive' : <><RotateCcw />Restore</>}</Button></div>)}{!loading && !items.length && <p className="p-5 text-sm text-[#8A9BB0]">No values found.</p>}</div>
    </div>
    <Dialog open={addOpen} onOpenChange={setAddOpen}><DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>Add {kind === 'department' ? 'department' : 'job title'}</DialogTitle><DialogDescription>Add an approved value for the selected organisation.</DialogDescription></DialogHeader><Input value={draft} onChange={(event) => setDraft(event.target.value)} autoFocus /><DialogFooter><Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button><Button disabled={saving || !draft.trim()} onClick={() => void create()}>{saving ? 'Adding…' : 'Add value'}</Button></DialogFooter></DialogContent></Dialog>
  </section>
}
