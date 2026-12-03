import supabase from '@/lib/supabaseClient'

export type AccountSession = {
  id: string
  createdAt: string
  updatedAt: string
  userAgent: string | null
  ipAddress: string | null
  isCurrent: boolean
}

export type ImpersonationAuditEntry = {
  id: string
  impersonatorId: string
  impersonatorName: string | null
  impersonatorEmail: string | null
  targetUserId: string
  targetName: string | null
  targetEmail: string | null
  startedAt: string
  expiresAt: string
  endedAt: string | null
  endReason: string | null
  userAgent: string | null
  ipAddress: string | null
}

type SessionRow = {
  id: string
  created_at: string
  updated_at: string
  user_agent: string | null
  ip_address: string | null
  is_current: boolean
}

type AuditRow = {
  id: string
  impersonator_id: string
  impersonator_name: string | null
  impersonator_email: string | null
  target_user_id: string
  target_name: string | null
  target_email: string | null
  started_at: string
  expires_at: string
  ended_at: string | null
  end_reason: string | null
  user_agent: string | null
  ip_address: string | null
}

export async function listAccountSessions(): Promise<AccountSession[]> {
  const { data, error } = await supabase.rpc('list_my_auth_sessions')
  if (error) throw error
  return ((data || []) as SessionRow[]).map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    userAgent: row.user_agent,
    ipAddress: row.ip_address,
    isCurrent: row.is_current,
  }))
}

export async function revokeAccountSession(sessionId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('revoke_my_auth_session', {
    p_session_id: sessionId,
  })
  if (error) throw error
  return data === true
}

export async function listImpersonationAudit(limit = 100): Promise<ImpersonationAuditEntry[]> {
  const { data, error } = await supabase.rpc('list_impersonation_audit', {
    p_limit: limit,
  })
  if (error) throw error
  return ((data || []) as AuditRow[]).map((row) => ({
    id: row.id,
    impersonatorId: row.impersonator_id,
    impersonatorName: row.impersonator_name,
    impersonatorEmail: row.impersonator_email,
    targetUserId: row.target_user_id,
    targetName: row.target_name,
    targetEmail: row.target_email,
    startedAt: row.started_at,
    expiresAt: row.expires_at,
    endedAt: row.ended_at,
    endReason: row.end_reason,
    userAgent: row.user_agent,
    ipAddress: row.ip_address,
  }))
}

export async function signOutCurrentSession(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: 'local' })
  if (error) throw error
}

export async function signOutAllSessions(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: 'global' })
  if (error) throw error
}
