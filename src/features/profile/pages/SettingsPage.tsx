import { Settings } from 'lucide-react'

import { useAuth } from '@/hooks/useAuth'

import AccountSecurityActions from '../components/AccountSecurityActions'
import ImpersonationAudit from '../components/ImpersonationAudit'
import SecurityTab from '../components/SecurityTab'
import SessionManagement from '../components/SessionManagement'

type SettingsPageProps = {
  showMfa?: boolean
  showImpersonationAudit?: boolean
}

export default function SettingsPage({
  showMfa = true,
  showImpersonationAudit = true,
}: SettingsPageProps) {
  const { role } = useAuth() as { role: string | null }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <div className="flex items-center gap-4 rounded-2xl bg-[linear-gradient(105deg,#B5DFE9_0%,#CDEEE5_50%,#A9D3E0_100%)] px-6 py-6">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/60 text-[#0D477B]">
          <Settings className="size-6" />
        </div>
        <div>
          <h1 className="font-['Plus_Jakarta_Sans'] text-2xl font-extrabold text-[#0D1F3C]">Settings</h1>
          <p className="mt-1 text-sm text-[#405A78]">Manage your sessions, password and sign-in protection.</p>
        </div>
      </div>

      <AccountSecurityActions />
      {showMfa && <SecurityTab />}
      <SessionManagement />
      {showImpersonationAudit && (role === 'superadmin' || role === 'super_admin') && (
        <ImpersonationAudit />
      )}
    </div>
  )
}
