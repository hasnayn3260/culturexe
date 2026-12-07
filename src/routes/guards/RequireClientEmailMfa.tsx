import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { KeyRound, LoaderCircle, LogOut, MailCheck, RefreshCw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  getClientEmailMfaStatus,
  sendClientEmailMfaCode,
  verifyClientEmailMfaCode,
} from '@/features/auth/services/clientEmailMfa'
import { useAuth } from '@/hooks/useAuth'
import supabase from '@/lib/supabaseClient'

type Props = { children: ReactNode }
type GateState = 'loading' | 'challenge' | 'verified' | 'error'

export default function RequireClientEmailMfa({ children }: Props) {
  const { role, impersonation } = useAuth() as unknown as {
    role: string | null
    impersonation: { sessionId?: string } | null
  }
  const [state, setState] = useState<GateState>('loading')
  const [code, setCode] = useState('')
  const [email, setEmail] = useState('your registered email address')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [resendSeconds, setResendSeconds] = useState(0)
  const [verifiedUntil, setVerifiedUntil] = useState<string | null>(null)

  const impersonationSessionId = impersonation?.sessionId

  const sendCode = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      const result = await sendClientEmailMfaCode(impersonationSessionId)
      if (result.verified) {
        setVerifiedUntil(result.verifiedUntil || null)
        setState('verified')
        return
      }
      if (result.email) setEmail(result.email)
      setResendSeconds(result.resendAfterSeconds || 60)
      setState('challenge')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'A verification code could not be sent.')
      setState('challenge')
    } finally {
      setBusy(false)
    }
  }, [impersonationSessionId])

  const load = useCallback(async () => {
    if (role !== 'client' && role !== 'organisation_owner') {
      setState('verified')
      return
    }
    setState('loading')
    setError('')
    try {
      const result = await getClientEmailMfaStatus(impersonationSessionId)
      if (result.verified || !result.required) {
        setVerifiedUntil(result.verifiedUntil || null)
        setState('verified')
        return
      }
      if (result.email) setEmail(result.email)
      setResendSeconds(result.resendAfterSeconds || 0)
      setState('challenge')
      if (!result.hasActiveChallenge) await sendCode()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Email verification could not be loaded.')
      setState('error')
    }
  }, [impersonationSessionId, role, sendCode])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (resendSeconds <= 0) return undefined
    const timer = window.setInterval(() => {
      setResendSeconds((current) => Math.max(0, current - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [resendSeconds])

  useEffect(() => {
    if (state !== 'verified' || !verifiedUntil) return undefined
    const delay = new Date(verifiedUntil).getTime() - Date.now()
    if (delay <= 0) {
      void load()
      return undefined
    }
    const timer = window.setTimeout(() => void load(), delay + 250)
    return () => window.clearTimeout(timer)
  }, [load, state, verifiedUntil])

  async function verify(event: FormEvent) {
    event.preventDefault()
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the six-digit code from your email.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await verifyClientEmailMfaCode(code, impersonationSessionId)
      if (!result.verified) throw new Error('The email code was not verified.')
      setVerifiedUntil(result.verifiedUntil || null)
      setState('verified')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The email code could not be verified.')
    } finally {
      setBusy(false)
    }
  }

  if (state === 'verified') return children

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#EEF5F9] p-4 sm:p-6">
      <section className="w-full max-w-lg rounded-[20px] bg-white p-6 shadow-[0_24px_70px_rgba(13,31,60,0.14)] sm:p-8">
        {state === 'loading' ? (
          <div className="flex min-h-56 items-center justify-center gap-3 text-sm text-[#70839D]">
            <LoaderCircle className="size-5 animate-spin text-[#1BBFB0]" />
            Checking email verification…
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-[#E5F8F5] text-[#078B80]">
              <MailCheck className="size-7" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0D1F3C]">Verify your sign-in</h1>
              <p className="mt-2 text-sm leading-6 text-[#70839D]">
                Enter the six-digit security code sent to <strong className="text-[#334B66]">{email}</strong>.
                The code expires after 10 minutes.
              </p>
            </div>

            <form onSubmit={verify} className="space-y-4">
              <label htmlFor="client-email-mfa-code" className="block text-sm font-semibold text-[#334B66]">
                Email verification code
              </label>
              <Input
                id="client-email-mfa-code"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                placeholder="000000"
                className="h-14 text-center text-xl font-semibold tracking-[0.35em]"
              />
              {error && (
                <p role="alert" className="rounded-xl border border-[#F4B9AE] bg-[#FFF3F0] px-4 py-3 text-sm text-[#B84632]">
                  {error}
                </p>
              )}
              <Button
                type="submit"
                disabled={busy || code.length !== 6}
                className="h-12 w-full bg-[#1BBFB0] text-white hover:bg-[#16AFA1]"
              >
                {busy ? <LoaderCircle className="animate-spin" /> : <KeyRound />}
                Verify and continue
              </Button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2EAF2] pt-5">
              <Button
                type="button"
                variant="ghost"
                disabled={busy || resendSeconds > 0}
                onClick={() => void sendCode()}
                className="text-[#087C72]"
              >
                <RefreshCw />
                {resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Send another code'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => void supabase.auth.signOut()}
                className="text-[#70839D]"
              >
                <LogOut /> Sign out
              </Button>
            </div>
          </div>
        )}
      </section>
    </main>
  )
}

