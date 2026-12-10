import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CircleCheck,
  CircleOff,
  LoaderCircle,
  Mail,
  Trash2,
} from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { useToast } from '@/components/toastContext'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import type { ManagedUser } from '../types'

export type UserConfirmationAction = 'activate' | 'deactivate' | 'delete' | 'resend_access_email'

type UserActionDialogProps = {
  open: boolean
  action: UserConfirmationAction
  user: ManagedUser | null
  pending?: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (
    user: ManagedUser,
    action: UserConfirmationAction,
  ) => Promise<unknown>
}

const content = {
  activate: {
    title: 'Enable sign-in for this user?',
    description:
      'The user can sign in and complete any remaining verification steps.',
    confirmLabel: 'Enable sign-in',
    successMessage: 'Sign-in enabled.',
    icon: CircleCheck,
    iconClassName: 'bg-[#E7F9F7] text-[#087C72]',
    buttonClassName: 'bg-[#1BBFB0] text-white hover:bg-[#16A99C]',
  },
  deactivate: {
    title: 'Disable sign-in for this user?',
    description:
      'The account will be blocked from signing in. The profile and survey records will remain available.',
    confirmLabel: 'Disable sign-in',
    successMessage: 'Sign-in disabled.',
    icon: CircleOff,
    iconClassName: 'bg-[#FFF4E8] text-[#C87922]',
    buttonClassName: 'bg-[#C87922] text-white hover:bg-[#AD671C]',
  },
  delete: {
    title: 'Permanently delete this user?',
    description:
      'This removes the authentication account and profile. This action cannot be undone, although existing survey records are not deleted.',
    confirmLabel: 'Delete permanently',
    successMessage: 'User deleted successfully.',
    icon: Trash2,
    iconClassName: 'bg-[#FFF0EE] text-[#D94A3A]',
    buttonClassName: 'bg-[#D94A3A] text-white hover:bg-[#C33D2F]',
  },
  resend_access_email: {
    title: 'Resend this access email?',
    description: 'Queue a new temporary password to the email shown below. For the original address, confirm the mailbox issue is resolved and reactivate it in Postmark first.',
    confirmLabel: 'Queue resend',
    successMessage: 'Access email queued for resend.',
    icon: Mail,
    iconClassName: 'bg-[#E7F9F7] text-[#087C72]',
    buttonClassName: 'bg-[#1BBFB0] text-white hover:bg-[#16A99C]',
  },
} satisfies Record<UserConfirmationAction, {
  title: string
  description: string
  confirmLabel: string
  successMessage: string
  icon: typeof AlertTriangle
  iconClassName: string
  buttonClassName: string
}>

export default function UserActionDialog({
  open,
  action,
  user,
  pending = false,
  onOpenChange,
  onConfirm,
}: UserActionDialogProps) {
  const showToast = useToast()
  const [confirmation, setConfirmation] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const details = content[action]
  const Icon = details.icon
  const userLabel = user?.fullName || user?.email || 'this user'
  const deleteConfirmation = user?.email || user?.id || ''
  const canConfirm =
    Boolean(user) &&
    (action !== 'delete' || (
      confirmation.trim() === deleteConfirmation && acknowledged
    ))

  useEffect(() => {
    if (!open) return
    setConfirmation('')
    setAcknowledged(false)
    setError(null)
  }, [action, open, user?.id])

  async function confirmAction() {
    if (!user || !canConfirm) return
    setError(null)

    try {
      await onConfirm(user, action)
      showToast(details.successMessage)
      onOpenChange(false)
    } catch (requestError) {
      const message = requestError instanceof Error
        ? requestError.message
        : 'The account could not be updated. Please try again.'
      setError(message)
      showToast(message, 'error')
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={pending ? undefined : onOpenChange}
    >
      <AlertDialogContent className="max-w-[calc(100%-2rem)] rounded-[18px] bg-white p-6 text-[#0D1F3C] shadow-[0_24px_64px_rgba(13,31,60,0.20)] ring-0 sm:max-w-115">
        <AlertDialogHeader className="items-start text-left">
          <AlertDialogMedia className={`rounded-xl ${details.iconClassName}`}>
            <Icon />
          </AlertDialogMedia>
          <AlertDialogTitle className="font-['Plus_Jakarta_Sans'] text-lg font-extrabold text-[#0D1F3C]">
            {details.title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-left leading-6 text-[#6D7D90]">
            <span className="font-semibold text-[#314966]">{userLabel}</span>
            {' — '}
            {details.description}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {action === 'resend_access_email' && (
          <p className="break-all text-sm font-semibold text-[#314966]">{user?.email}</p>
        )}

        {action === 'delete' && (
          <div className="space-y-4 rounded-xl border border-[#F1D1CC] bg-[#FFF8F7] p-4">
            <div>
              <Label
                htmlFor="delete-user-confirmation"
                className="mb-2 block leading-5 text-[#7A3B33]"
              >
                Enter <span className="font-bold">{deleteConfirmation}</span> to confirm
              </Label>
              <Input
                id="delete-user-confirmation"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                autoComplete="off"
                disabled={pending}
                className="h-10 border-[#E8B9B2] bg-white text-[#0D1F3C] focus-visible:border-[#D94A3A] focus-visible:ring-[#D94A3A]/20"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-3 text-sm leading-5 text-[#7A3B33]">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(event) => setAcknowledged(event.target.checked)}
                disabled={pending}
                className="mt-0.5 size-4 shrink-0 accent-[#D94A3A]"
              />
              <span>
                I confirm that I understand this action permanently deletes the
                user’s account and profile and cannot be undone.
              </span>
            </label>
          </div>
        )}

        {error && (
          <Alert variant="destructive" className="border-[#F4B6AE] bg-[#FFF5F3]">
            <AlertTriangle />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <AlertDialogFooter className="-mx-6 -mb-6 mt-1 rounded-b-[18px] border-[#E8EDF3] bg-[#F8FAFC] px-6 py-4">
          <AlertDialogCancel
            disabled={pending}
            className="h-10 border-[#D6E0EB] bg-white px-5 text-[#526A88]"
          >
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            type="button"
            onClick={() => void confirmAction()}
            disabled={!canConfirm || pending}
            className={`h-10 px-5 font-bold ${details.buttonClassName}`}
          >
            {pending && <LoaderCircle className="animate-spin" />}
            {details.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
