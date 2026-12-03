import { useState } from 'react'
import { KeyRound, LoaderCircle, LockKeyhole, LogOut, Mail } from 'lucide-react'

import PasswordRequirements from '@/components/PasswordRequirements'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/hooks/useAuth'
import { getPasswordValidationError } from '@/lib/passwordPolicy'
import { userErrorMessage } from '@/lib/errors/normaliseClientError'

import { signOutAllSessions } from '../services/accountSecurity'

type SettingsAuth = {
  profile: { email?: string | null } | null
  updatePassword: (password: string) => Promise<void>
  resetPasswordForEmail: (email: string) => Promise<void>
}

export default function AccountSecurityActions() {
  const { profile, updatePassword, resetPasswordForEmail } = useAuth() as SettingsAuth
  const showToast = useToast()
  const [resetOpen, setResetOpen] = useState(false)
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordFocused, setPasswordFocused] = useState(false)
  const [pending, setPending] = useState<'password' | 'email' | 'logout' | null>(null)

  async function savePassword() {
    const requirement = getPasswordValidationError(password)
    if (requirement) {
      showToast(`Password must contain: ${requirement.toLowerCase()}.`, 'error')
      return
    }
    if (password !== confirmPassword) {
      showToast('The password confirmation does not match.', 'error')
      return
    }
    setPending('password')
    try {
      await updatePassword(password)
      setPassword('')
      setConfirmPassword('')
      setResetOpen(false)
      showToast('Your password has been updated.')
    } catch (error) {
      showToast(userErrorMessage(error, 'The password could not be updated.'), 'error')
    } finally {
      setPending(null)
    }
  }

  async function sendResetEmail() {
    if (!profile?.email) {
      showToast('No email address is linked to this profile.', 'error')
      return
    }
    setPending('email')
    try {
      await resetPasswordForEmail(profile.email)
      showToast(`A password reset email was sent to ${profile.email}.`)
    } catch (error) {
      showToast(userErrorMessage(error, 'The reset email could not be sent.'), 'error')
    } finally {
      setPending(null)
    }
  }

  async function logoutEverywhere() {
    setPending('logout')
    try {
      await signOutAllSessions()
      window.location.assign('/login')
    } catch (error) {
      showToast(userErrorMessage(error, 'Your sessions could not be closed.'), 'error')
      setPending(null)
    }
  }

  return (
    <>
      <section className="rounded-2xl border border-[#DCE4EE] bg-white px-6 py-5 shadow-[0_8px_24px_rgba(13,31,60,0.04)]">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="font-['Plus_Jakarta_Sans'] text-lg font-extrabold text-[#0D1F3C]">Account security</h2>
            <p className="mt-1 text-sm text-[#6D7D90]">Manage your password and close signed-in sessions.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="outline" onClick={() => setResetOpen(true)} className="h-10 rounded-[10px] border-[#D8E2EC] px-4 text-[#0D1F3C]">
              <LockKeyhole className="size-4" /> Reset password
            </Button>
            <Button type="button" variant="outline" disabled={pending !== null} onClick={() => void sendResetEmail()} className="h-10 rounded-[10px] border-[#D8E2EC] px-4 text-[#0D1F3C]">
              {pending === 'email' ? <LoaderCircle className="size-4 animate-spin" /> : <Mail className="size-4" />}
              Send reset email
            </Button>
            <Button type="button" disabled={pending !== null} onClick={() => setLogoutOpen(true)} className="h-10 rounded-[10px] bg-[#D94135] px-4 text-white hover:bg-[#C5352B]">
              <LogOut className="size-4" /> Log out all sessions
            </Button>
          </div>
        </div>
      </section>

      <Dialog open={resetOpen} onOpenChange={(open) => pending !== 'password' && setResetOpen(open)}>
        <DialogContent className="max-w-md rounded-2xl bg-white p-0 text-[#0D1F3C]">
          <DialogHeader className="border-b border-[#E5EBF2] px-6 py-5 text-left">
            <DialogTitle className="text-lg font-extrabold">Reset your password</DialogTitle>
            <DialogDescription>Choose a new password for your CultureXe account.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 px-6 py-5">
            <div className="space-y-2">
              <Label htmlFor="settings-password">New password</Label>
              <div className="relative">
                <Input id="settings-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} onFocus={() => setPasswordFocused(true)} onBlur={() => setPasswordFocused(false)} />
                <PasswordRequirements password={password} visible={passwordFocused} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="settings-password-confirm">Confirm password</Label>
              <Input id="settings-password-confirm" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
            </div>
          </div>
          <DialogFooter className="px-6 py-4">
            <DialogClose render={<Button type="button" variant="outline" disabled={pending === 'password'} />}>Cancel</DialogClose>
            <Button type="button" disabled={pending === 'password'} onClick={() => void savePassword()} className="bg-[#1BBFB0] text-white hover:bg-[#16AFA1]">
              {pending === 'password' ? <LoaderCircle className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
              Update password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={logoutOpen} onOpenChange={(open) => pending !== 'logout' && setLogoutOpen(open)}>
        <DialogContent className="max-w-md rounded-2xl bg-white p-0 text-[#0D1F3C]">
          <DialogHeader className="border-b border-[#E5EBF2] px-6 py-5 text-left">
            <DialogTitle className="text-lg font-extrabold">Log out all sessions?</DialogTitle>
            <DialogDescription>This closes every CultureXe session for your account, including this browser.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="px-6 py-4">
            <DialogClose render={<Button type="button" variant="outline" disabled={pending === 'logout'} />}>Cancel</DialogClose>
            <Button type="button" disabled={pending === 'logout'} onClick={() => void logoutEverywhere()} className="bg-[#D94135] text-white hover:bg-[#C5352B]">
              {pending === 'logout' ? <LoaderCircle className="size-4 animate-spin" /> : <LogOut className="size-4" />}
              Log out all sessions
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
