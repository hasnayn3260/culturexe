import { ShieldCheck, UserRoundCog } from 'lucide-react'

import { useToast } from '@/components/toastContext'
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
import { useAuth } from '@/hooks/useAuth'
import { userErrorMessage } from '@/lib/errors/normaliseClientError'
import {
  endImpersonation,
  type ImpersonationStartResponse,
} from '@/features/impersonation/impersonationClient'

import type { ManagedUser } from '../types'

type ImpersonationAuth = {
  startImpersonation: (userId: string) => Promise<ImpersonationStartResponse>
}

const READY_MESSAGE = 'culturexe:impersonation-ready'
const START_MESSAGE = 'culturexe:impersonation-start'
const RESULT_MESSAGE = 'culturexe:impersonation-result'

function waitForPopupMessage(
  popup: Window,
  type: string,
  timeoutMilliseconds: number,
): Promise<MessageEvent> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      window.removeEventListener('message', receive)
      reject(new Error('The impersonation tab did not respond. Please try again.'))
    }, timeoutMilliseconds)
    const receive = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== popup ||
        event.data?.type !== type
      ) return
      window.clearTimeout(timeout)
      window.removeEventListener('message', receive)
      resolve(event)
    }
    window.addEventListener('message', receive)
  })
}

export default function ImpersonateUserDialog({
  open,
  user,
  pending,
  onOpenChange,
  onPendingChange,
}: {
  open: boolean
  user: ManagedUser | null
  pending: boolean
  onOpenChange: (open: boolean) => void
  onPendingChange: (pending: boolean) => void
}) {
  const { startImpersonation } = useAuth() as unknown as ImpersonationAuth
  const showToast = useToast()

  async function confirm() {
    if (!user) return
    const popup = window.open(
      '/impersonation-session',
      'culturexe-impersonation-tab',
    )
    if (!popup) {
      showToast('Allow pop-ups for CultureXe to open an impersonation session.', 'error')
      return
    }
    popup.focus()
    onPendingChange(true)
    let issued: ImpersonationStartResponse | null = null
    try {
      const ready = waitForPopupMessage(popup, READY_MESSAGE, 15_000)
      ;[issued] = await Promise.all([startImpersonation(user.id), ready])
      const result = waitForPopupMessage(popup, RESULT_MESSAGE, 20_000)
      popup.postMessage({ type: START_MESSAGE, issued }, window.location.origin)
      const response = await result
      if (!response.data?.ok) {
        throw new Error(response.data?.message || 'The temporary session could not be started.')
      }
      showToast(`Opened an impersonation tab for ${user.fullName || user.email}.`)
      onOpenChange(false)
      onPendingChange(false)
    } catch (error) {
      if (issued) {
        await endImpersonation(issued.sessionId, 'start_failed').catch(() => undefined)
      }
      popup.close()
      showToast(userErrorMessage(error, 'Could not start impersonation.'), 'error')
      onPendingChange(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent className="max-w-lg rounded-2xl border-[#DFE6EE] bg-white p-0 text-[#0D1F3C] shadow-[0_24px_70px_rgba(13,31,60,0.22)]">
        <DialogHeader className="border-b border-[#E7ECF2] px-6 py-5 text-left">
          <div className="mb-2 flex size-11 items-center justify-center rounded-xl bg-[#E7F9F7] text-[#087C72]">
            <UserRoundCog className="size-6" />
          </div>
          <DialogTitle className="text-xl font-extrabold">Impersonate this user?</DialogTitle>
          <DialogDescription className="mt-1 text-sm leading-6 text-[#6F829B]">
            A separate tab will temporarily use this account’s role, organisation access and permissions. Your administrator tab remains signed in.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-6 py-5">
          <div className="rounded-xl border border-[#DCE6EF] bg-[#F7FAFC] px-4 py-3">
            <div className="font-bold text-[#0D1F3C]">{user?.fullName || 'Unnamed user'}</div>
            <div className="mt-0.5 text-sm text-[#71849C]">{user?.email || 'No email'}</div>
            <div className="mt-2 text-xs font-semibold text-[#526A88]">
              {user?.organisation?.name || 'No organisation'} · {user?.role || 'No role'}
            </div>
          </div>
          <div className="flex gap-3 rounded-xl border border-[#E8D59B] bg-[#FFF9E8] px-4 py-3 text-sm leading-5 text-[#6D5518]">
            <ShieldCheck className="mt-0.5 size-5 shrink-0" />
            <span>
              The session lasts up to 60 minutes and is audited. Returning, signing out or reaching the time limit closes the impersonation tab.
            </span>
          </div>
        </div>

        <DialogFooter className="border-t border-[#E7ECF2] px-6 py-4">
          <DialogClose
            render={<Button type="button" variant="outline" disabled={pending} />}
          >
            Cancel
          </DialogClose>
          <Button
            type="button"
            disabled={pending || !user}
            onClick={() => void confirm()}
            className="bg-[#1BBFB0] text-white hover:bg-[#13AFA1]"
          >
            <UserRoundCog className="size-4" />
            {pending ? 'Starting…' : 'Start impersonation'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

