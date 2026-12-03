import { useCallback, useEffect, useState } from 'react'
import { LoaderCircle, RefreshCw, UserRoundCog } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { userErrorMessage } from '@/lib/errors/normaliseClientError'

import { listImpersonationAudit, type ImpersonationAuditEntry } from '../services/accountSecurity'

const REASON_LABELS: Record<string, string> = {
  returned: 'Returned to admin', expired: 'Time limit reached', sign_out: 'Signed out',
  start_failed: 'Start failed', superseded: 'Replaced by a new session',
  origin_access_revoked: 'Administrator access revoked', target_access_revoked: 'User access revoked',
}

function formatDate(value: string | null) {
  if (!value) return 'Active'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unavailable'
  return new Intl.DateTimeFormat('en-ZA', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Johannesburg' }).format(date).replace(',', ' at')
}

function identity(name: string | null, email: string | null) {
  return <><div className="font-semibold text-[#0D1F3C]">{name || 'Unknown user'}</div><div className="mt-0.5 max-w-52 truncate text-xs text-[#8A9BB0]">{email || 'Email unavailable'}</div></>
}

export default function ImpersonationAudit() {
  const [entries, setEntries] = useState<ImpersonationAuditEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try { setEntries(await listImpersonationAudit()) }
    catch (caught) { setError(userErrorMessage(caught, 'The impersonation audit could not be loaded.')) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  return (
    <section className="overflow-hidden rounded-2xl border border-[#DCE4EE] bg-white shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5EBF2] px-6 py-5">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F9F7] text-[#087C72]"><UserRoundCog className="size-5" /></div>
          <div><h2 className="font-['Plus_Jakarta_Sans'] text-lg font-extrabold text-[#0D1F3C]">Impersonation audit</h2><p className="mt-1 text-sm text-[#6D7D90]">Review every administrator impersonation session and how it ended.</p></div>
        </div>
        <Button type="button" variant="outline" onClick={() => void load()} disabled={loading} className="rounded-[10px] border-[#D8E2EC]"><RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} /> Refresh</Button>
      </div>
      {loading && entries.length === 0 ? <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-[#71849C]"><LoaderCircle className="size-4 animate-spin" /> Loading audit history…</div>
        : error ? <div className="m-6 rounded-xl border border-[#F0C2B9] bg-[#FFF3F0] p-4 text-sm text-[#A43B2B]">{error}</div>
          : entries.length === 0 ? <div className="px-6 py-12 text-center text-sm text-[#71849C]">No impersonation sessions have been recorded yet.</div>
            : <div className="max-h-[390px] overflow-auto"><table className="w-full min-w-[920px] text-left"><thead className="sticky top-0 z-10 bg-[#F7F9FC] text-xs uppercase tracking-[0.08em] text-[#8193AA]"><tr><th className="px-6 py-3.5">Administrator</th><th className="px-4 py-3.5">Impersonated user</th><th className="px-4 py-3.5">Started</th><th className="px-4 py-3.5">Outcome</th><th className="px-6 py-3.5">Device / IP</th></tr></thead><tbody className="divide-y divide-[#E5EBF2]">{entries.map((entry) => <tr key={entry.id} className="text-sm"><td className="px-6 py-4">{identity(entry.impersonatorName, entry.impersonatorEmail)}</td><td className="px-4 py-4">{identity(entry.targetName, entry.targetEmail)}</td><td className="whitespace-nowrap px-4 py-4 text-[#0D1F3C]">{formatDate(entry.startedAt)}</td><td className="px-4 py-4"><Badge variant="outline" className={entry.endedAt ? 'border-[#DDE5EE] bg-[#F4F7FA] text-[#52657D]' : 'border-[#A8E2DB] bg-[#E7F9F7] text-[#087C72]'}>{entry.endedAt ? (REASON_LABELS[entry.endReason || ''] || entry.endReason || 'Ended') : 'Active'}</Badge>{entry.endedAt && <div className="mt-1 text-xs text-[#8A9BB0]">{formatDate(entry.endedAt)}</div>}</td><td className="px-6 py-4"><div className="max-w-60 truncate text-[#52657D]">{entry.userAgent || 'Device unavailable'}</div><div className="mt-1 text-xs text-[#8A9BB0]">{entry.ipAddress || 'IP unavailable'}</div></td></tr>)}</tbody></table></div>}
    </section>
  )
}
