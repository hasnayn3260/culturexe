import { useCallback, useEffect, useState } from 'react'
import { CircleAlert, LoaderCircle, LogOut, RefreshCw } from 'lucide-react'

import { useToast } from '@/components/toastContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { userErrorMessage } from '@/lib/errors/normaliseClientError'

import {
  listAccountSessions,
  revokeAccountSession,
  signOutCurrentSession,
  type AccountSession,
} from '../services/accountSecurity'

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unavailable'
  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    hour12: false, timeZone: 'Africa/Johannesburg',
  }).format(date).replace(',', ' at')
}

function deviceName(userAgent: string | null) {
  if (!userAgent) return 'Unknown device'
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /Firefox\//.test(userAgent) ? 'Firefox' : /Chrome\//.test(userAgent) ? 'Chrome' : /Safari\//.test(userAgent) ? 'Safari' : 'Browser'
  const os = /iPhone|iPad/.test(userAgent) ? 'iOS' : /Android/.test(userAgent) ? 'Android' : /Mac OS X|Macintosh/.test(userAgent) ? 'macOS' : /Windows/.test(userAgent) ? 'Windows' : /Linux/.test(userAgent) ? 'Linux' : 'device'
  return `${browser} · ${os}`
}

export default function SessionManagement() {
  const showToast = useToast()
  const [sessions, setSessions] = useState<AccountSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<AccountSession | null>(null)
  const [revoking, setRevoking] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setSessions(await listAccountSessions())
    } catch (caught) {
      setError(userErrorMessage(caught, 'Your active sessions could not be loaded.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function revoke() {
    if (!selected) return
    setRevoking(true)
    try {
      const removed = await revokeAccountSession(selected.id)
      if (!removed) throw new Error('This session is no longer active.')
      if (selected.isCurrent) {
        await signOutCurrentSession()
        window.location.assign('/login')
        return
      }
      setSelected(null)
      showToast('The device session has been logged out.')
      await load()
    } catch (caught) {
      showToast(userErrorMessage(caught, 'The session could not be logged out.'), 'error')
    } finally {
      setRevoking(false)
    }
  }

  return (
    <>
      <section className="overflow-hidden rounded-2xl border border-[#DCE4EE] bg-white shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5EBF2] px-6 py-5">
          <div>
            <h2 className="font-['Plus_Jakarta_Sans'] text-lg font-extrabold text-[#0D1F3C]">Session management</h2>
            <p className="mt-1 text-sm text-[#6D7D90]">Review active devices and close any session you no longer recognise.</p>
          </div>
          <Button type="button" variant="outline" onClick={() => void load()} disabled={loading} className="rounded-[10px] border-[#D8E2EC] text-[#0D1F3C]">
            <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} /> Refresh
          </Button>
        </div>

        {loading && sessions.length === 0 ? (
          <div className="flex min-h-44 items-center justify-center gap-2 text-sm text-[#71849C]"><LoaderCircle className="size-4 animate-spin" /> Loading active sessions…</div>
        ) : error ? (
          <div className="m-6 flex items-start gap-3 rounded-xl border border-[#F0C2B9] bg-[#FFF3F0] p-4 text-sm text-[#A43B2B]"><CircleAlert className="mt-0.5 size-5 shrink-0" /><span>{error}</span></div>
        ) : sessions.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#71849C]">No active sessions were found.</div>
        ) : (
          <div className="max-h-[390px] overflow-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead className="sticky top-0 z-10 bg-[#F7F9FC] text-xs uppercase tracking-[0.08em] text-[#8193AA]">
                <tr><th className="px-6 py-3.5">Device</th><th className="px-4 py-3.5">Status</th><th className="px-4 py-3.5">Last used</th><th className="px-4 py-3.5">Signed in</th><th className="px-6 py-3.5 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-[#E5EBF2]">
                {sessions.map((session) => (
                  <tr key={session.id} className="text-sm text-[#0D1F3C]">
                    <td className="px-6 py-4"><div className="font-semibold">{deviceName(session.userAgent)}</div><div className="mt-0.5 text-xs text-[#8A9BB0]">{session.ipAddress || 'IP unavailable'}</div></td>
                    <td className="px-4 py-4"><Badge variant="outline" className={session.isCurrent ? 'border-[#194D91] bg-[#194D91] text-white' : 'border-[#E1E7EF] bg-[#F2F5F9] text-[#52657D]'}>{session.isCurrent ? 'Current session' : 'Active'}</Badge></td>
                    <td className="whitespace-nowrap px-4 py-4">{formatDate(session.updatedAt)}</td>
                    <td className="whitespace-nowrap px-4 py-4">{formatDate(session.createdAt)}</td>
                    <td className="px-6 py-4 text-right"><Button type="button" variant="outline" onClick={() => setSelected(session)} className="rounded-[9px] border-[#D8E2EC]"><LogOut className="size-4" />{session.isCurrent ? 'Log out this session' : 'Log out this device'}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={selected !== null} onOpenChange={(open) => !open && !revoking && setSelected(null)}>
        <DialogContent className="max-w-md rounded-2xl bg-white p-0 text-[#0D1F3C]">
          <DialogHeader className="border-b border-[#E5EBF2] px-6 py-5 text-left">
            <DialogTitle className="text-lg font-extrabold">Log out this session?</DialogTitle>
            <DialogDescription>{selected?.isCurrent ? 'You will be returned to the sign-in page.' : `This will revoke access from ${deviceName(selected?.userAgent || null)}.`}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="px-6 py-4">
            <DialogClose render={<Button type="button" variant="outline" disabled={revoking} />}>Cancel</DialogClose>
            <Button type="button" disabled={revoking} onClick={() => void revoke()} className="bg-[#D94135] text-white hover:bg-[#C5352B]">{revoking ? <LoaderCircle className="size-4 animate-spin" /> : <LogOut className="size-4" />}Log out</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
