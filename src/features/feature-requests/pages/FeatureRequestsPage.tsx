import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, CheckCircle2, Clock3, Copy, Download, Eye, Lightbulb, RefreshCw, Search, Sparkles } from 'lucide-react'

import { useToast } from '@/components/toastContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

import { useFeatureRequests } from '../hooks/useFeatureRequests'
import type { FeatureRequest, FeatureRequestStatus } from '../types'

const STATUS_LABELS: Record<FeatureRequestStatus, string> = { submitted: 'Submitted', under_review: 'Under review', planned: 'Planned', declined: 'Declined', delivered: 'Delivered', duplicate: 'Duplicate' }
const STATUS_CLASSES: Record<FeatureRequestStatus, string> = {
  submitted: 'border-[#FFD2C8] bg-[#FFF3F0] text-[#A44732]', under_review: 'border-[#EAD9A5] bg-[#FFF9E9] text-[#80611B]',
  planned: 'border-[#BCD9EE] bg-[#EDF6FC] text-[#2479AF]', declined: 'border-[#D9E1EA] bg-[#F2F5F8] text-[#52677F]',
  delivered: 'border-[#AEE8DD] bg-[#EAF9F6] text-[#087C72]', duplicate: 'border-[#DCCEF0] bg-[#F6F1FB] text-[#705193]',
}
type ArchiveFilter = 'current' | 'archived' | 'all'
function featureLabel(item: FeatureRequest) { return `FEAT-${String(item.request_number).padStart(5, '0')}` }
function formatDate(value: string) { return new Intl.DateTimeFormat('en-ZA', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value)) }
function downloadRequest(item: FeatureRequest) {
  const content = `# ${featureLabel(item)} — ${item.title}\n\n- **Organisation:** ${item.organisations?.name || 'Not linked'}\n- **Suggested by:** ${item.requester_name} <${item.requester_email}>\n- **Category:** ${item.category}\n- **Value:** ${item.priority}\n- **Status:** ${STATUS_LABELS[item.status]}\n- **Submitted:** ${formatDate(item.created_at)}\n- **Page:** ${item.route}\n\n## Problem or opportunity\n\n${item.problem}\n\n## Desired outcome\n\n${item.desired_outcome}\n\n## Expected benefit\n\n${item.benefit || 'Not supplied'}\n\n## Extra context\n\n${item.extra_context || 'None'}\n\n## Product-team update\n\n${item.support_note || 'None'}\n`
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }))
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${featureLabel(item)}-feature-request.md`; anchor.click(); URL.revokeObjectURL(url)
}

export default function FeatureRequestsPage() {
  const showToast = useToast()
  const { requests, loading, saving, error, refetch, update, setArchived } = useFeatureRequests()
  const [selected, setSelected] = useState<FeatureRequest | null>(null)
  const [status, setStatus] = useState<FeatureRequestStatus>('submitted')
  const [supportNote, setSupportNote] = useState('')
  const [duplicateOf, setDuplicateOf] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [archiveFilter, setArchiveFilter] = useState<ArchiveFilter>('current')

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return requests.filter((item) => (archiveFilter === 'all' || (archiveFilter === 'archived' ? Boolean(item.archived_at) : !item.archived_at)) && (statusFilter === 'all' || item.status === statusFilter) && (!query || [featureLabel(item), item.title, item.requester_name, item.requester_email, item.organisations?.name, item.category].some((value) => value?.toLowerCase().includes(query))))
  }, [archiveFilter, requests, search, statusFilter])
  const current = requests.filter((item) => !item.archived_at)
  const counts = { total: current.length, archived: requests.length - current.length, submitted: current.filter((item) => item.status === 'submitted').length, review: current.filter((item) => item.status === 'under_review').length, planned: current.filter((item) => item.status === 'planned').length, delivered: current.filter((item) => item.status === 'delivered').length }

  function openRequest(item: FeatureRequest) { setSelected(item); setStatus(item.status); setSupportNote(item.support_note || ''); setDuplicateOf(item.duplicate_of) }
  async function saveStatus() {
    if (!selected) return
    if (status === 'duplicate' && !duplicateOf) { showToast('Select the original feature suggestion first.', 'error'); return }
    try {
      const result = await update({ id: selected.id, status, supportNote: supportNote.trim(), duplicateOf: status === 'duplicate' ? duplicateOf : null })
      showToast(`${featureLabel(result.request)} updated to ${STATUS_LABELS[status].toLowerCase()}.`)
      if (result.warning) showToast(result.warning, 'error')
      setSelected(null)
    } catch { /* shared error handling displays the support-coded message */ }
  }
  async function toggleArchived(item: FeatureRequest) {
    try { await setArchived({ id: item.id, archived: !item.archived_at }); showToast(`${featureLabel(item)} ${item.archived_at ? 'restored' : 'archived'}.`) }
    catch { /* shared error handling displays the support-coded message */ }
  }

  const stats = [['Total suggestions', counts.total, Lightbulb], ['New', counts.submitted, Sparkles], ['Under review', counts.review, Clock3], ['Planned', counts.planned, Clock3], ['Delivered', counts.delivered, CheckCircle2]] as const
  return <div className="max-w-full min-w-0 space-y-6 overflow-hidden p-6 lg:p-8">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><div className="text-xs font-bold tracking-[0.18em] text-[#1AAFA2] uppercase">Support</div><h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[#0D1F3C]">Feature suggestions</h1><p className="mt-2 text-sm text-[#7A8DA5]">Review product needs separately from operational defects.</p></div><Button variant="outline" onClick={() => void refetch()} disabled={loading}><RefreshCw className={loading ? 'animate-spin' : ''} /> Refresh</Button></div>
    <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">{stats.map(([label, value, Icon]) => <Card key={label} className="w-full border-[#DCE5EF] shadow-none sm:w-auto sm:min-w-40"><CardContent className="flex items-center gap-2.5 p-3.5"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#FFF7E8] text-[#A66C0C]"><Icon className="size-[18px]" /></span><div><div className="text-lg leading-none font-extrabold text-[#0D1F3C]">{value}</div><div className="mt-1 whitespace-nowrap text-xs font-semibold text-[#7A8DA5]">{label}</div></div></CardContent></Card>)}</div>
    <Card className="w-full min-w-0 overflow-hidden border-[#DCE5EF] shadow-none"><CardContent className="p-0">
      <div className="grid gap-3 border-b border-[#E5EBF2] p-4 sm:grid-cols-[minmax(0,1fr)_12rem_12rem]"><div className="relative"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8A9BB0]" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search suggestion, requester or organisation" className="pl-9" /></div><Select value={statusFilter} onValueChange={(value) => setStatusFilter(value || 'all')}><SelectTrigger><SelectValue>{(value) => value === 'all' ? 'All statuses' : STATUS_LABELS[value as FeatureRequestStatus]}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select><Select value={archiveFilter} onValueChange={(value) => setArchiveFilter((value || 'current') as ArchiveFilter)}><SelectTrigger><SelectValue>{(value) => value === 'archived' ? `Archived (${counts.archived})` : value === 'all' ? `All (${requests.length})` : `Current (${counts.total})`}</SelectValue></SelectTrigger><SelectContent><SelectItem value="current">Current ({counts.total})</SelectItem><SelectItem value="archived">Archived ({counts.archived})</SelectItem><SelectItem value="all">All ({requests.length})</SelectItem></SelectContent></Select></div>
      {error && <div className="m-4 rounded-xl border border-[#FFD2C8] bg-[#FFF3F0] p-4 text-sm text-[#A44732]">Feature suggestions are unavailable. Use the reference in the notification when contacting support.</div>}
      {!error && loading && <div className="p-10 text-center text-sm text-[#7A8DA5]">Loading feature suggestions…</div>}
      {!error && !loading && filtered.length === 0 && <div className="p-10 text-center"><Lightbulb className="mx-auto mb-3 size-8 text-[#9BADBF]" /><div className="font-bold text-[#0D1F3C]">No matching suggestions</div></div>}
      {!error && !loading && filtered.length > 0 && <div className="max-h-[32.5rem] w-full min-w-0 overflow-auto overscroll-contain"><table className="w-full table-fixed text-left text-sm"><colgroup><col className="w-[19%]" /><col className="w-[12%]" /><col className="w-[18%]" /><col className="w-[13%]" /><col className="w-[10%]" /><col className="w-[14%]" /><col className="w-[14%]" /></colgroup><thead className="sticky top-0 z-10 bg-[#F7F9FC] text-[11px] tracking-[0.12em] text-[#8295AC] uppercase shadow-[0_1px_0_#E8EDF3]"><tr><th className="px-5 py-3">Suggestion</th><th className="px-4 py-3">Organisation</th><th className="px-4 py-3">Requester</th><th className="px-4 py-3">Area</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Submitted</th><th className="px-3 py-3 text-center">Actions</th></tr></thead><tbody className="divide-y divide-[#E8EDF3]">{filtered.map((item) => <tr key={item.id} className="h-24 hover:bg-[#FBFCFE]"><td className="min-w-0 px-5 py-4 align-middle"><div className="flex min-w-0 flex-wrap items-center gap-2"><span className="shrink-0 font-bold text-[#0D1F3C]">{featureLabel(item)}</span>{item.archived_at && <Badge variant="outline" className="shrink-0">Archived</Badge>}</div><div className="mt-1 truncate text-[#536A84]" title={item.title}>{item.title}</div></td><td className="min-w-0 break-words px-4 py-4 align-middle text-[#536A84]">{item.organisations?.name || 'Not linked'}</td><td className="min-w-0 px-4 py-4 align-middle"><div className="truncate font-semibold text-[#0D1F3C]" title={item.requester_name}>{item.requester_name}</div><div className="truncate text-xs text-[#8295AC]" title={item.requester_email}>{item.requester_email}</div></td><td className="min-w-0 break-words px-4 py-4 align-middle capitalize text-[#536A84]"><div>{item.category}</div><div className="text-xs text-[#8295AC]">{item.priority.replaceAll('_', ' ')}</div></td><td className="px-4 py-4 align-middle"><Badge variant="outline" className={STATUS_CLASSES[item.status]}>{STATUS_LABELS[item.status]}</Badge></td><td className="px-4 py-4 align-middle leading-5 text-[#536A84]">{formatDate(item.created_at)}</td><td className="px-3 py-4 align-middle"><div className="flex items-center justify-center gap-2 whitespace-nowrap"><Button size="icon-sm" variant="outline" onClick={() => downloadRequest(item)} title="Download request"><Download /></Button><Button size="icon-sm" variant="outline" onClick={() => openRequest(item)} title="Review suggestion"><Eye /></Button><Button size="icon-sm" variant="outline" onClick={() => void toggleArchived(item)} disabled={saving} title={item.archived_at ? 'Restore' : 'Archive'}>{item.archived_at ? <ArchiveRestore /> : <Archive />}</Button></div></td></tr>)}</tbody></table></div>}
    </CardContent></Card>
    <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null) }}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{selected ? `${featureLabel(selected)} · ${selected.title}` : 'Feature suggestion'}</DialogTitle><DialogDescription>Review the product need and keep the requester updated.</DialogDescription></DialogHeader>{selected && <div className="space-y-5"><div className="grid gap-3 rounded-xl bg-[#F7F9FC] p-4 text-sm sm:grid-cols-2"><div><span className="text-[#8295AC]">Requester</span><div className="font-semibold text-[#0D1F3C]">{selected.requester_name} · {selected.requester_email}</div></div><div><span className="text-[#8295AC]">Organisation</span><div className="font-semibold text-[#0D1F3C]">{selected.organisations?.name || 'Not linked'}</div></div></div><div><Label>Problem or opportunity</Label><p className="mt-1 whitespace-pre-wrap rounded-xl border border-[#DCE5EF] p-3 text-sm text-[#334B66]">{selected.problem}</p></div><div><Label>Desired outcome</Label><p className="mt-1 whitespace-pre-wrap rounded-xl border border-[#DCE5EF] p-3 text-sm text-[#334B66]">{selected.desired_outcome}</p></div>{selected.benefit && <div><Label>Expected benefit</Label><p className="mt-1 whitespace-pre-wrap rounded-xl border border-[#DCE5EF] p-3 text-sm text-[#334B66]">{selected.benefit}</p></div>}{selected.feature_request_attachments.length > 0 && <div><Label>Attachments</Label><div className="mt-2 flex flex-wrap gap-2">{selected.feature_request_attachments.map((attachment) => <Button key={attachment.id} size="sm" variant="outline" render={<a href={attachment.download_url || '#'} target="_blank" rel="noreferrer" />}>{attachment.original_name}</Button>)}</div></div>}<div className="grid gap-4 border-t border-[#E5EBF2] pt-5 sm:grid-cols-2"><div><Label>Status</Label><Select value={status} onValueChange={(value) => setStatus(value as FeatureRequestStatus)}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>{status === 'duplicate' && <div><Label>Original suggestion</Label><Select value={duplicateOf} onValueChange={setDuplicateOf}><SelectTrigger className="mt-1"><SelectValue placeholder="Select original suggestion" /></SelectTrigger><SelectContent>{requests.filter((item) => item.id !== selected.id).map((item) => <SelectItem key={item.id} value={item.id}>{featureLabel(item)} · {item.title}</SelectItem>)}</SelectContent></Select></div>}</div><div><Label htmlFor="feature-support-note">Update for the requester</Label><textarea id="feature-support-note" value={supportNote} onChange={(event) => setSupportNote(event.target.value)} rows={4} className="mt-1 w-full resize-y rounded-lg border border-[#DCE5EF] bg-white px-3 py-2 text-sm outline-none focus:border-[#1BBFB0] focus:ring-3 focus:ring-[#1BBFB0]/20" /><p className="mt-1 text-xs text-[#8295AC]">Changing the status sends the matching email update.</p></div></div>}<DialogFooter><Button variant="outline" onClick={() => setSelected(null)}>Cancel</Button><Button onClick={() => void saveStatus()} disabled={saving}>{saving ? 'Saving…' : 'Save update'}</Button></DialogFooter></DialogContent></Dialog>
  </div>
}
