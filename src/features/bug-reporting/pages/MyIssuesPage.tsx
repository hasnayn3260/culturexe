import { Bug, CheckCircle2, Clock3, Paperclip, RefreshCw } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useAuth } from '@/hooks/useAuth'

import { useMyBugReports } from '../hooks/useMyBugReports'
import type { BugReportStatus } from '../types'

const STATUS: Record<BugReportStatus, { label: string; className: string }> = {
  reported: { label: 'Received', className: 'border-[#FFD2C8] bg-[#FFF3F0] text-[#A44732]' },
  investigating: { label: 'Investigating', className: 'border-[#EAD9A5] bg-[#FFF9E9] text-[#80611B]' },
  resolved: { label: 'Resolved', className: 'border-[#AEE8DD] bg-[#EAF9F6] text-[#087C72]' },
  closed: { label: 'Closed', className: 'border-[#D9E1EA] bg-[#F2F5F8] text-[#52677F]' },
  duplicate: { label: 'Duplicate', className: 'border-[#DCCEF0] bg-[#F6F1FB] text-[#705193]' },
}

function reportLabel(number: number) { return `BUG-${String(number).padStart(5, '0')}` }
function date(value: string) {
  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value))
}

export default function MyIssuesPage({ enabled = true }: { enabled?: boolean }) {
  const { user } = useAuth() as { user: { id: string } | null }
  const { reports, loading, error, refetch } = useMyBugReports(user?.id, enabled)
  const openCount = reports.filter((report) => report.status === 'reported' || report.status === 'investigating').length
  const resolvedCount = reports.filter((report) => report.status === 'resolved' || report.status === 'closed').length
  const stats: Array<[string, number, LucideIcon]> = [
    ['Total reports', reports.length, Bug],
    ['In progress', openCount, Clock3],
    ['Resolved or closed', resolvedCount, CheckCircle2],
  ]

  return (
    <div className="space-y-6">
      <div className="page-hero">
        <div className="hero-title">My reported issues</div>
        <div className="hero-sub">Follow support progress here while email updates continue as normal.</div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map(([label, value, Icon]) => <Card key={label} className="border-[#DCE5EF] shadow-none"><CardContent className="flex items-center gap-4 p-5"><span className="grid size-11 place-items-center rounded-xl bg-[#EAF8F6] text-[#0A8A7E]"><Icon className="size-5" /></span><div><div className="text-2xl font-extrabold text-[#0D1F3C]">{value}</div><div className="text-sm text-[#7A8DA5]">{label}</div></div></CardContent></Card>)}
      </div>
      <Card className="border-[#DCE5EF] shadow-none"><CardContent className="p-0">
        <div className="flex items-center justify-between border-b border-[#E5EBF2] p-5"><div><h2 className="font-extrabold text-[#0D1F3C]">Issue history</h2><p className="mt-1 text-sm text-[#7A8DA5]">Status changes appear automatically.</p></div><Button variant="outline" size="sm" onClick={() => void refetch()} disabled={loading}><RefreshCw className={loading ? 'animate-spin' : ''} /> Refresh</Button></div>
        {error && <div className="m-5 rounded-xl border border-[#FFD2C8] bg-[#FFF3F0] p-4 text-sm text-[#A44732]">Your issues are temporarily unavailable. Use the support reference shown in the notification if this continues.</div>}
        {!error && loading && <div className="p-12 text-center text-sm text-[#7A8DA5]">Loading your issues…</div>}
        {!error && !loading && reports.length === 0 && <div className="p-12 text-center"><Bug className="mx-auto mb-3 size-9 text-[#9BADBF]" /><div className="font-bold text-[#0D1F3C]">No issues reported</div><p className="mt-1 text-sm text-[#7A8DA5]">Use Report a bug whenever something is not working as expected.</p></div>}
        {!error && !loading && reports.length > 0 && <div className="divide-y divide-[#E8EDF3]">{reports.map((report) => { const status = STATUS[report.status]; return <div key={report.id} className="grid gap-3 p-5 md:grid-cols-[1fr_auto] md:items-start"><div><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-extrabold tracking-[0.08em] text-[#3288B8]">{reportLabel(report.report_number)}</span><Badge variant="outline" className={status.className}>{status.label}</Badge><span className="text-xs capitalize text-[#8295AC]">{report.category} · {report.severity}</span></div><h3 className="mt-2 font-extrabold text-[#0D1F3C]">{report.summary}</h3><p className="mt-1 text-sm text-[#536A84]">{report.support_note || (report.status === 'reported' ? 'Your report has been received and is waiting for review.' : 'Support will add an update when more information is available.')}</p>{report.bug_report_attachments.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{report.bug_report_attachments.map((attachment) => <Button key={attachment.id} variant="outline" size="sm" render={<a href={attachment.download_url || '#'} target="_blank" rel="noreferrer" />}><Paperclip /> {attachment.original_name}</Button>)}</div>}</div><div className="text-xs text-[#8295AC] md:text-right"><div>Reported {date(report.created_at)}</div><div className="mt-1">Updated {date(report.updated_at)}</div></div></div>})}</div>}
      </CardContent></Card>
    </div>
  )
}
