import { useMemo, useState } from 'react'
import { Bug, CheckCircle2, Clock3, Copy, Eye, RefreshCw, Search } from 'lucide-react'

import { useToast } from '@/components/Toast'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'

import { useBugReports } from '../hooks/useBugReports'
import type { BugReport, BugReportStatus } from '../types'

const STATUS_LABELS: Record<BugReportStatus, string> = {
  reported: 'Reported', investigating: 'Investigating', resolved: 'Resolved',
  closed: 'Closed', duplicate: 'Duplicate',
}

const STATUS_CLASSES: Record<BugReportStatus, string> = {
  reported: 'border-[#FFD2C8] bg-[#FFF3F0] text-[#A44732]',
  investigating: 'border-[#EAD9A5] bg-[#FFF9E9] text-[#80611B]',
  resolved: 'border-[#AEE8DD] bg-[#EAF9F6] text-[#087C72]',
  closed: 'border-[#D9E1EA] bg-[#F2F5F8] text-[#52677F]',
  duplicate: 'border-[#DCCEF0] bg-[#F6F1FB] text-[#705193]',
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value))
}

function reportLabel(report: BugReport) { return `BUG-${String(report.report_number).padStart(5, '0')}` }

export default function IssuesPage() {
  const showToast = useToast()
  const { reports, loading, saving, error, refetch, update } = useBugReports()
  const [selected, setSelected] = useState<BugReport | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [status, setStatus] = useState<BugReportStatus>('reported')
  const [supportNote, setSupportNote] = useState('')
  const [duplicateOf, setDuplicateOf] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return reports.filter((report) => (
      (statusFilter === 'all' || report.status === statusFilter) &&
      (!query || [reportLabel(report), report.summary, report.reporter_name, report.reporter_email,
        report.organisations?.name, report.category].some((value) => value?.toLowerCase().includes(query)))
    ))
  }, [reports, search, statusFilter])

  const counts = useMemo(() => ({
    total: reports.length,
    open: reports.filter((report) => report.status === 'reported').length,
    investigating: reports.filter((report) => report.status === 'investigating').length,
    resolved: reports.filter((report) => report.status === 'resolved').length,
    closed: reports.filter((report) => report.status === 'closed').length,
    duplicate: reports.filter((report) => report.status === 'duplicate').length,
  }), [reports])

  function openReport(report: BugReport) {
    setSelected(report)
    setStatus(report.status)
    setSupportNote(report.support_note || '')
    setDuplicateOf(report.duplicate_of)
  }

  async function saveStatus() {
    if (!selected) return
    if (status === 'duplicate' && !duplicateOf) {
      showToast('Select the original issue before marking this report as a duplicate.', 'error')
      return
    }
    try {
      const result = await update({
        id: selected.id, status, supportNote: supportNote.trim(),
        duplicateOf: status === 'duplicate' ? duplicateOf : null,
      })
      showToast(`Issue ${reportLabel(result.report)} updated to ${STATUS_LABELS[status].toLowerCase()}.`)
      if (result.warning) showToast(result.warning, 'error')
      setSelected(null)
    } catch {
      // Shared error handling already displays a support-coded message.
    }
  }

  const stats = [
    ['Total issues', counts.total, Bug], ['New reports', counts.open, Bug],
    ['Investigating', counts.investigating, Clock3], ['Resolved', counts.resolved, CheckCircle2],
    ['Closed', counts.closed, CheckCircle2],
    ['Duplicates', counts.duplicate, Copy],
  ] as const

  return (
    <div className="space-y-6 p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><div className="text-xs font-bold tracking-[0.18em] text-[#1AAFA2] uppercase">Support</div><h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[#0D1F3C]">Reported issues</h1><p className="mt-2 text-sm text-[#7A8DA5]">Review diagnostics, track progress and keep reporters updated.</p></div>
        <Button variant="outline" onClick={() => void refetch()} disabled={loading}><RefreshCw className={loading ? 'animate-spin' : ''} /> Refresh</Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {stats.map(([label, value, Icon]) => <Card key={label} className="border-[#DCE5EF] shadow-none"><CardContent className="flex items-center gap-3 p-4"><span className="grid size-10 place-items-center rounded-xl bg-[#EAF8F6] text-[#0A8A7E]"><Icon className="size-5" /></span><div><div className="text-2xl font-extrabold text-[#0D1F3C]">{value}</div><div className="text-xs font-semibold text-[#7A8DA5]">{label}</div></div></CardContent></Card>)}
      </div>

      <Card className="border-[#DCE5EF] shadow-none"><CardContent className="p-0">
        <div className="flex flex-col gap-3 border-b border-[#E5EBF2] p-4 sm:flex-row">
          <div className="relative flex-1"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8A9BB0]" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search issue, reporter or organisation" className="pl-9" /></div>
          <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value || 'all')}><SelectTrigger className="w-full sm:w-48"><SelectValue>{(value) => value === 'all' ? 'All statuses' : STATUS_LABELS[value as BugReportStatus]}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>
        </div>
        {error && <div className="m-4 rounded-xl border border-[#FFD2C8] bg-[#FFF3F0] p-4 text-sm text-[#A44732]">Issue reports are unavailable. Use the reference in the notification when contacting support.</div>}
        {!error && loading && <div className="p-10 text-center text-sm text-[#7A8DA5]">Loading issue reports…</div>}
        {!error && !loading && filtered.length === 0 && <div className="p-10 text-center"><Bug className="mx-auto mb-3 size-8 text-[#9BADBF]" /><div className="font-bold text-[#0D1F3C]">No matching issues</div><div className="mt-1 text-sm text-[#7A8DA5]">New reports will appear here.</div></div>}
        {!error && !loading && filtered.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-[#F7F9FC] text-[11px] tracking-[0.12em] text-[#8295AC] uppercase"><tr><th className="px-5 py-3">Issue</th><th className="px-4 py-3">Organisation</th><th className="px-4 py-3">Reporter</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Reported</th><th className="px-4 py-3 text-right">Action</th></tr></thead><tbody className="divide-y divide-[#E8EDF3]">{filtered.map((report) => <tr key={report.id} className="hover:bg-[#FBFCFE]"><td className="px-5 py-4"><div className="font-bold text-[#0D1F3C]">{reportLabel(report)}</div><div className="mt-1 max-w-[280px] truncate text-[#536A84]">{report.summary}</div></td><td className="px-4 py-4 text-[#536A84]">{report.organisations?.name || 'Not linked'}</td><td className="px-4 py-4"><div className="font-semibold text-[#0D1F3C]">{report.reporter_name}</div><div className="text-xs text-[#8295AC]">{report.reporter_email}</div></td><td className="px-4 py-4 capitalize text-[#536A84]">{report.category}<div className="text-xs capitalize text-[#8295AC]">{report.severity}</div></td><td className="px-4 py-4"><Badge variant="outline" className={STATUS_CLASSES[report.status]}>{STATUS_LABELS[report.status]}</Badge></td><td className="px-4 py-4 text-[#536A84]">{formatDate(report.created_at)}</td><td className="px-4 py-4 text-right"><Button size="sm" variant="outline" onClick={() => openReport(report)}><Eye /> Review</Button></td></tr>)}</tbody></table></div>}
      </CardContent></Card>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null) }}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{selected ? `${reportLabel(selected)} · ${selected.summary}` : 'Issue details'}</DialogTitle><DialogDescription>Review the captured diagnostic context and update the reporter.</DialogDescription></DialogHeader>{selected && <div className="space-y-5">
        <div className="grid gap-3 rounded-xl bg-[#F7F9FC] p-4 text-sm sm:grid-cols-2"><div><span className="text-[#8295AC]">Reporter</span><div className="font-semibold text-[#0D1F3C]">{selected.reporter_name} · {selected.reporter_email}</div></div><div><span className="text-[#8295AC]">Organisation</span><div className="font-semibold text-[#0D1F3C]">{selected.organisations?.name || 'Not linked'}</div></div><div><span className="text-[#8295AC]">Page</span><div className="break-all text-[#0D1F3C]">{selected.route}</div></div><div><span className="text-[#8295AC]">Environment</span><div className="text-[#0D1F3C]">{[selected.browser_name, selected.browser_version, selected.os_name, selected.device_type].filter(Boolean).join(' · ') || 'Not available'}</div></div></div>
        <div><Label>What happened</Label><p className="mt-1 whitespace-pre-wrap rounded-xl border border-[#DCE5EF] p-3 text-sm text-[#334B66]">{selected.description}</p></div>
        {selected.extra_context && <div><Label>Extra context</Label><p className="mt-1 whitespace-pre-wrap rounded-xl border border-[#DCE5EF] p-3 text-sm text-[#334B66]">{selected.extra_context}</p></div>}
        {selected.bug_report_attachments.length > 0 && <div><Label>Attachments</Label><div className="mt-2 flex flex-wrap gap-2">{selected.bug_report_attachments.map((attachment) => <Button key={attachment.id} size="sm" variant="outline" render={<a href={attachment.download_url || '#'} target="_blank" rel="noreferrer" />}>{attachment.original_name}</Button>)}</div></div>}
        <div className="grid gap-4 border-t border-[#E5EBF2] pt-5 sm:grid-cols-2"><div><Label>Status</Label><Select value={status} onValueChange={(value) => setStatus(value as BugReportStatus)}><SelectTrigger className="mt-1 w-full"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>{status === 'duplicate' && <div><Label>Original issue</Label><Select value={duplicateOf} onValueChange={setDuplicateOf}><SelectTrigger className="mt-1 w-full"><SelectValue placeholder="Select original issue" /></SelectTrigger><SelectContent>{reports.filter((report) => report.id !== selected.id).map((report) => <SelectItem key={report.id} value={report.id}>{reportLabel(report)} · {report.summary}</SelectItem>)}</SelectContent></Select></div>}</div>
        <div><Label htmlFor="issue-support-note">Update for the reporter</Label><textarea id="issue-support-note" value={supportNote} onChange={(event) => setSupportNote(event.target.value)} rows={4} placeholder="Add a concise progress or resolution note" className="mt-1 w-full resize-y rounded-lg border border-[#DCE5EF] bg-white px-3 py-2 text-sm outline-none focus:border-[#1BBFB0] focus:ring-3 focus:ring-[#1BBFB0]/20" /><p className="mt-1 text-xs text-[#8295AC]">Saving a changed status sends the matching status email to the reporter.</p></div>
      </div>}<DialogFooter><Button variant="outline" onClick={() => setSelected(null)}>Cancel</Button><Button onClick={() => void saveStatus()} disabled={saving} className="bg-[#1BBFB0] text-white hover:bg-[#16AFA1]">{saving ? 'Saving…' : 'Save update'}</Button></DialogFooter></DialogContent></Dialog>
    </div>
  )
}
