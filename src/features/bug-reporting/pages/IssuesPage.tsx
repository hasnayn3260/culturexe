import { useMemo, useState } from 'react'
import {
  Archive, ArchiveRestore, Bug, CheckCircle2, Clock3, Copy, Download, Eye, RefreshCw, Search,
} from 'lucide-react'

import { useToast } from '@/components/toastContext'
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

type ArchiveFilter = 'current' | 'archived' | 'all'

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
function isAutomatic(report: BugReport) { return report.source.startsWith('automatic-') }

function jsonBlock(value: unknown) {
  return JSON.stringify(value ?? {}, null, 2).replaceAll('```', '``\u200b`')
}

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function markdownReport(report: BugReport) {
  const attachments = report.bug_report_attachments.length
    ? report.bug_report_attachments.map((attachment) => (
      `- [${attachment.original_name}](${attachment.download_url || '#'}) — ${attachment.content_type}, ${fileSize(attachment.size_bytes)}`
    )).join('\n')
    : 'None'
  const details = {
    id: report.id,
    report_number: report.report_number,
    organisation_id: report.organisation_id,
    organisation_name: report.organisations?.name || null,
    reporter_id: report.reporter_id,
    reporter_name: report.reporter_name,
    reporter_email: report.reporter_email,
    reporter_role: report.reporter_role,
    source: report.source,
    category: report.category,
    severity: report.severity,
    status: report.status,
    summary: report.summary,
    description: report.description,
    extra_context: report.extra_context,
    support_note: report.support_note,
    duplicate_of: report.duplicate_of,
    status_code: report.status_code,
    component: report.component,
    route: report.route,
    url: report.url,
    page_title: report.page_title,
    browser: { name: report.browser_name, version: report.browser_version },
    os_name: report.os_name,
    device_type: report.device_type,
    app_version: report.app_version,
    user_agent: report.user_agent,
    viewport: report.viewport,
    target: report.target,
    diagnostic_context: report.diagnostic_context,
    attachments: report.bug_report_attachments.map((attachment) => ({
      id: attachment.id,
      original_name: attachment.original_name,
      content_type: attachment.content_type,
      size_bytes: attachment.size_bytes,
      created_at: attachment.created_at,
    })),
    status_changed_at: report.status_changed_at,
    resolved_at: report.resolved_at,
    closed_at: report.closed_at,
    archived_at: report.archived_at,
    archived_by: report.archived_by,
    occurred_at: report.occurred_at,
    created_at: report.created_at,
    updated_at: report.updated_at,
    first_seen_at: report.first_seen_at,
    last_seen_at: report.last_seen_at,
    occurrence_count: report.occurrence_count,
  }

  return `# CultureXe issue ${reportLabel(report)}

## Summary

${report.summary}

| Field | Value |
| --- | --- |
| Organisation | ${report.organisations?.name || 'Not linked'}${report.organisation_id ? ` (${report.organisation_id})` : ''} |
| Reported or detected by | ${report.reporter_name} <${report.reporter_email}> |
| Source | ${report.source} |
| Category | ${report.category} |
| Severity | ${report.severity} |
| Status | ${STATUS_LABELS[report.status]} |
| Page | ${report.route} |
| Occurred | ${formatDate(report.occurred_at)} |
| Last seen | ${formatDate(report.last_seen_at)} |
| Occurrences | ${report.occurrence_count} |

## What happened

${report.description || 'No description was captured.'}

## Extra context

${report.extra_context || 'None'}

## Support update

${report.support_note || 'None'}

## Attachments

${attachments}

## Full diagnostic report

\`\`\`json
${jsonBlock(details)}
\`\`\`
`
}

function downloadReport(report: BugReport) {
  const blob = new Blob([markdownReport(report)], { type: 'text/markdown;charset=utf-8' })
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = `${reportLabel(report)}-full-report.md`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(href)
}

export default function IssuesPage() {
  const showToast = useToast()
  const { reports, loading, saving, error, refetch, update, setArchived } = useBugReports()
  const [selected, setSelected] = useState<BugReport | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [archiveFilter, setArchiveFilter] = useState<ArchiveFilter>('current')
  const [status, setStatus] = useState<BugReportStatus>('reported')
  const [supportNote, setSupportNote] = useState('')
  const [duplicateOf, setDuplicateOf] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return reports.filter((report) => (
      (archiveFilter === 'all'
        || (archiveFilter === 'archived' ? Boolean(report.archived_at) : !report.archived_at)) &&
      (statusFilter === 'all' || report.status === statusFilter) &&
      (!query || [reportLabel(report), report.summary, report.reporter_name, report.reporter_email,
        report.organisations?.name, report.category].some((value) => value?.toLowerCase().includes(query)))
    ))
  }, [archiveFilter, reports, search, statusFilter])

  const counts = useMemo(() => {
    const current = reports.filter((report) => !report.archived_at)
    return {
      total: current.length,
      archived: reports.length - current.length,
      open: current.filter((report) => report.status === 'reported').length,
      investigating: current.filter((report) => report.status === 'investigating').length,
      resolved: current.filter((report) => report.status === 'resolved').length,
      closed: current.filter((report) => report.status === 'closed').length,
      duplicate: current.filter((report) => report.status === 'duplicate').length,
    }
  }, [reports])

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

  async function toggleArchived(report: BugReport) {
    const archived = !report.archived_at
    try {
      await setArchived({ id: report.id, archived })
      showToast(`${reportLabel(report)} ${archived ? 'archived' : 'restored to the current queue'}.`)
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
    <div className="max-w-full min-w-0 space-y-6 overflow-hidden p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><div className="text-xs font-bold tracking-[0.18em] text-[#1AAFA2] uppercase">Support</div><h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[#0D1F3C]">Reported issues</h1><p className="mt-2 text-sm text-[#7A8DA5]">Review diagnostics, track progress and keep reporters updated.</p></div>
        <Button variant="outline" onClick={() => void refetch()} disabled={loading}><RefreshCw className={loading ? 'animate-spin' : ''} /> Refresh</Button>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        {stats.map(([label, value, Icon]) => <Card key={label} className="w-full border-[#DCE5EF] shadow-none sm:w-auto sm:min-w-40"><CardContent className="flex items-center gap-2.5 p-3.5"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#EAF8F6] text-[#0A8A7E]"><Icon className="size-[18px]" /></span><div className="min-w-0"><div className="text-lg leading-none font-extrabold text-[#0D1F3C]">{value}</div><div className="mt-1 whitespace-nowrap text-xs font-semibold text-[#7A8DA5]">{label}</div></div></CardContent></Card>)}
      </div>

      <Card className="w-full min-w-0 overflow-hidden border-[#DCE5EF] shadow-none"><CardContent className="w-full min-w-0 p-0">
        <div className="grid min-w-0 gap-3 border-b border-[#E5EBF2] p-4 sm:grid-cols-[minmax(0,1fr)_12rem_12rem]">
          <div className="relative min-w-0 flex-1"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8A9BB0]" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search issue, reporter or organisation" className="w-full pl-9" /></div>
          <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value || 'all')}><SelectTrigger className="w-full shrink-0 sm:w-48"><SelectValue>{(value) => value === 'all' ? 'All statuses' : STATUS_LABELS[value as BugReportStatus]}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>
          <Select value={archiveFilter} onValueChange={(value) => setArchiveFilter((value || 'current') as ArchiveFilter)}><SelectTrigger className="w-full shrink-0 sm:w-48"><SelectValue>{(value) => value === 'archived' ? `Archived (${counts.archived})` : value === 'all' ? `All issues (${reports.length})` : `Current (${counts.total})`}</SelectValue></SelectTrigger><SelectContent><SelectItem value="current">Current ({counts.total})</SelectItem><SelectItem value="archived">Archived ({counts.archived})</SelectItem><SelectItem value="all">All issues ({reports.length})</SelectItem></SelectContent></Select>
        </div>
        {error && <div className="m-4 rounded-xl border border-[#FFD2C8] bg-[#FFF3F0] p-4 text-sm text-[#A44732]">Issue reports are unavailable. Use the reference in the notification when contacting support.</div>}
        {!error && loading && <div className="p-10 text-center text-sm text-[#7A8DA5]">Loading issue reports…</div>}
        {!error && !loading && filtered.length === 0 && <div className="p-10 text-center"><Bug className="mx-auto mb-3 size-8 text-[#9BADBF]" /><div className="font-bold text-[#0D1F3C]">No matching issues</div><div className="mt-1 text-sm text-[#7A8DA5]">New reports will appear here.</div></div>}
        {!error && !loading && filtered.length > 0 && (
          <div className="max-h-[32.5rem] w-full min-w-0 overflow-auto overscroll-contain">
            <table className="w-full table-fixed text-left text-sm">
              <colgroup>
                <col className="w-[19%]" />
                <col className="w-[12%]" />
                <col className="w-[18%]" />
                <col className="w-[13%]" />
                <col className="w-[10%]" />
                <col className="w-[14%]" />
                <col className="w-[14%]" />
              </colgroup>
              <thead className="sticky top-0 z-10 bg-[#F7F9FC] text-[11px] tracking-[0.12em] text-[#8295AC] uppercase shadow-[0_1px_0_#E8EDF3]">
                <tr>
                  <th className="px-5 py-3">Issue</th>
                  <th className="px-4 py-3">Organisation</th>
                  <th className="px-4 py-3">Reporter</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Reported</th>
                  <th className="px-3 py-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EDF3]">
                {filtered.map((report) => (
                  <tr key={report.id} className="h-24 hover:bg-[#FBFCFE]">
                    <td className="min-w-0 px-5 py-4 align-middle">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="shrink-0 font-bold text-[#0D1F3C]">{reportLabel(report)}</span>
                        {isAutomatic(report) && <Badge variant="outline" className="shrink-0 border-[#BCD9EE] bg-[#EDF6FC] text-[#2479AF]">Automatic</Badge>}
                        {report.archived_at && <Badge variant="outline" className="shrink-0 border-[#D9E1EA] bg-[#F2F5F8] text-[#52677F]">Archived</Badge>}
                      </div>
                      <div className="mt-1 truncate text-[#536A84]" title={report.summary}>{report.summary}</div>
                      {isAutomatic(report) && report.occurrence_count > 1 && <div className="mt-1 text-xs font-semibold text-[#8295AC]">{report.occurrence_count} occurrences</div>}
                    </td>
                    <td className="min-w-0 break-words px-4 py-4 align-middle text-[#536A84]">{report.organisations?.name || 'Not linked'}</td>
                    <td className="min-w-0 px-4 py-4 align-middle">
                      <div className="truncate font-semibold text-[#0D1F3C]" title={report.reporter_name}>{report.reporter_name}</div>
                      <div className="truncate text-xs text-[#8295AC]" title={report.reporter_email}>{report.reporter_email}</div>
                    </td>
                    <td className="min-w-0 break-words px-4 py-4 align-middle capitalize text-[#536A84]">
                      <div>{isAutomatic(report) ? report.source.replace('automatic-', 'Automated ') : report.category}</div>
                      <div className="text-xs capitalize text-[#8295AC]">{report.severity}</div>
                    </td>
                    <td className="px-4 py-4 align-middle"><Badge variant="outline" className={STATUS_CLASSES[report.status]}>{STATUS_LABELS[report.status]}</Badge></td>
                    <td className="px-4 py-4 align-middle leading-5 text-[#536A84]">{formatDate(isAutomatic(report) ? report.last_seen_at : report.created_at)}</td>
                    <td className="px-3 py-4 align-middle">
                      <div className="flex items-center justify-center gap-2 whitespace-nowrap">
                        <Button size="icon-sm" variant="outline" onClick={() => downloadReport(report)} aria-label={`Download ${reportLabel(report)} full report`} title="Download full report"><Download /></Button>
                        <Button size="icon-sm" variant="outline" onClick={() => openReport(report)} aria-label={`Review ${reportLabel(report)}`} title="Review issue"><Eye /></Button>
                        <Button size="icon-sm" variant="outline" onClick={() => void toggleArchived(report)} disabled={saving} aria-label={`${report.archived_at ? 'Restore' : 'Archive'} ${reportLabel(report)}`} title={report.archived_at ? 'Restore to current queue' : 'Archive issue'}>{report.archived_at ? <ArchiveRestore /> : <Archive />}</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent></Card>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null) }}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{selected ? `${reportLabel(selected)} · ${selected.summary}` : 'Issue details'}</DialogTitle><DialogDescription>Review the captured diagnostic context and update the reporter.</DialogDescription></DialogHeader>{selected && <div className="space-y-5">
        <div className="grid gap-3 rounded-xl bg-[#F7F9FC] p-4 text-sm sm:grid-cols-2"><div><span className="text-[#8295AC]">Reporter</span><div className="font-semibold text-[#0D1F3C]">{selected.reporter_name} · {selected.reporter_email}</div></div><div><span className="text-[#8295AC]">Organisation</span><div className="font-semibold text-[#0D1F3C]">{selected.organisations?.name || 'Not linked'}</div></div><div><span className="text-[#8295AC]">Page</span><div className="break-all text-[#0D1F3C]">{selected.route}</div></div><div><span className="text-[#8295AC]">Environment</span><div className="text-[#0D1F3C]">{[selected.browser_name, selected.browser_version, selected.os_name, selected.device_type].filter(Boolean).join(' · ') || 'Not available'}</div></div></div>
        <div><Label>What happened</Label><p className="mt-1 whitespace-pre-wrap rounded-xl border border-[#DCE5EF] p-3 text-sm text-[#334B66]">{selected.description}</p></div>
        {selected.extra_context && <div><Label>Extra context</Label><p className="mt-1 whitespace-pre-wrap rounded-xl border border-[#DCE5EF] p-3 text-sm text-[#334B66]">{selected.extra_context}</p></div>}
        {selected.bug_report_attachments.length > 0 && <div><Label>Attachments</Label><div className="mt-2 flex flex-wrap gap-2">{selected.bug_report_attachments.map((attachment) => <Button key={attachment.id} size="sm" variant="outline" render={<a href={attachment.download_url || '#'} target="_blank" rel="noreferrer" />}>{attachment.original_name}</Button>)}</div></div>}
        <div className="grid gap-4 border-t border-[#E5EBF2] pt-5 sm:grid-cols-2"><div><Label>Status</Label><Select value={status} onValueChange={(value) => setStatus(value as BugReportStatus)}><SelectTrigger className="mt-1 w-full"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>{status === 'duplicate' && <div><Label>Original issue</Label><Select value={duplicateOf} onValueChange={setDuplicateOf}><SelectTrigger className="mt-1 w-full"><SelectValue placeholder="Select original issue" /></SelectTrigger><SelectContent>{reports.filter((report) => report.id !== selected.id).map((report) => <SelectItem key={report.id} value={report.id}>{reportLabel(report)} · {report.summary}</SelectItem>)}</SelectContent></Select></div>}</div>
        <div><Label htmlFor="issue-support-note">{isAutomatic(selected) ? 'Internal investigation note' : 'Update for the reporter'}</Label><textarea id="issue-support-note" value={supportNote} onChange={(event) => setSupportNote(event.target.value)} rows={4} placeholder="Add a concise progress or resolution note" className="mt-1 w-full resize-y rounded-lg border border-[#DCE5EF] bg-white px-3 py-2 text-sm outline-none focus:border-[#1BBFB0] focus:ring-3 focus:ring-[#1BBFB0]/20" /><p className="mt-1 text-xs text-[#8295AC]">{isAutomatic(selected) ? 'Automatically detected issues never send reporter or status emails.' : 'Saving a changed status sends the matching status email to the reporter.'}</p></div>
      </div>}<DialogFooter><Button variant="outline" onClick={() => setSelected(null)}>Cancel</Button><Button onClick={() => void saveStatus()} disabled={saving} className="bg-[#1BBFB0] text-white hover:bg-[#16AFA1]">{saving ? 'Saving…' : 'Save update'}</Button></DialogFooter></DialogContent></Dialog>
    </div>
  )
}
