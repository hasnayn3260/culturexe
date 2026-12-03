import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Clock3, LogOut, ShieldCheck } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useToast } from '@/components/toastContext'
import { useAuth } from '@/hooks/useAuth'
import { userErrorMessage } from '@/lib/errors/normaliseClientError'

type ImpersonationState = {
  expiresAt: string
  target: { fullName: string | null; email: string | null }
  impersonator: { fullName: string | null; email: string | null }
}

type ImpersonationAuth = {
  impersonation: ImpersonationState | null
  stopImpersonation: () => Promise<void>
}

function remaining(expiresAt: string, now: number): string {
  const milliseconds = Math.max(0, new Date(expiresAt).getTime() - now)
  const minutes = Math.max(0, Math.ceil(milliseconds / 60_000))
  return `${minutes} min remaining`
}

export default function ImpersonationBanner({ children }: { children: ReactNode }) {
  const { impersonation, stopImpersonation } = useAuth() as unknown as ImpersonationAuth
  const showToast = useToast()
  const [now, setNow] = useState(Date.now())
  const [returning, setReturning] = useState(false)

  useEffect(() => {
    if (!impersonation) return undefined
    const interval = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(interval)
  }, [impersonation])

  const timeLeft = useMemo(
    () => impersonation ? remaining(impersonation.expiresAt, now) : '',
    [impersonation, now],
  )

  async function returnToAdmin() {
    setReturning(true)
    try {
      await stopImpersonation()
    } catch (error) {
      showToast(userErrorMessage(error, 'Could not restore the administrator session.'), 'error')
      setReturning(false)
    }
  }

  return (
    <div className={impersonation ? 'pt-[58px]' : ''}>
      {impersonation && (
        <div
          role="status"
          className="fixed inset-x-0 top-0 z-[9998] flex min-h-[58px] items-center justify-between gap-4 border-b border-[#E8D59B] bg-[#FFF8E4] px-4 py-2 text-[#5E4914] shadow-[0_5px_18px_rgba(13,31,60,0.12)] md:px-7"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#F6E8B9]">
              <ShieldCheck className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold">
                Impersonating {impersonation.target.fullName || impersonation.target.email || 'user'}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#826A2C]">
                <Clock3 className="size-3.5" />
                {timeLeft} · Actions use this user’s access and permissions
              </div>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={returning}
            onClick={() => void returnToAdmin()}
            className="shrink-0 border-[#D9BE70] bg-white text-[#5E4914] hover:bg-[#FFFDF7] hover:text-[#3F300C]"
          >
            <LogOut className="size-4" />
            {returning ? 'Returning…' : 'Return to admin'}
          </Button>
        </div>
      )}
      {children}
    </div>
  )
}

