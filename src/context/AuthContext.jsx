import { useState, useEffect, useCallback, useRef } from 'react'
import supabase from '../lib/supabaseClient'
import { validatePassword } from '../lib/passwordPolicy'
import { AuthContext } from './authContextCore'
import {
  beginImpersonation,
  checkImpersonation,
  endImpersonation,
} from '../features/impersonation/impersonationClient'

const IMPERSONATION_STORAGE_KEY = 'culturexe:impersonation-session'
const PROFILE_RETRY_DELAYS_MS = [0, 350, 1000]

function isTransientNetworkError(error) {
  const message = String(error?.message || error || '').toLowerCase()
  return message.includes('failed to fetch') ||
    message.includes('network') ||
    message.includes('load failed') ||
    message.includes('timeout')
}

function wait(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds))
}

function readImpersonation() {
  try {
    const value = window.sessionStorage.getItem(IMPERSONATION_STORAGE_KEY)
    if (!value) return null
    const parsed = JSON.parse(value)
    if (
      !parsed?.sessionId ||
      !parsed?.expiresAt ||
      !parsed?.target?.id
    ) return null
    return parsed
  } catch {
    return null
  }
}

function storeImpersonation(value) {
  if (value) {
    window.sessionStorage.setItem(IMPERSONATION_STORAGE_KEY, JSON.stringify(value))
  } else {
    window.sessionStorage.removeItem(IMPERSONATION_STORAGE_KEY)
  }
}

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null)
  const [profile, setProfile] = useState(null)
  const [role, setRole]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [impersonation, setImpersonation] = useState(() => readImpersonation())
  const stoppingImpersonation = useRef(false)
  const loadedProfileUserId = useRef(null)

  const loadProfile = useCallback(async (authUser) => {
    if (!authUser) {
      loadedProfileUserId.current = null
      setUser(null); setProfile(null); setRole(null)
      return
    }
    let lastError = null
    for (const delay of PROFILE_RETRY_DELAYS_MS) {
      if (delay > 0) await wait(delay)
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', authUser.id)
          .maybeSingle()
        if (error) throw error
        setUser(authUser)
        setProfile(data)
        setRole(data?.role || null)
        loadedProfileUserId.current = authUser.id
        return
      } catch (error) {
        lastError = error
        if (!isTransientNetworkError(error)) break
      }
    }
    console.error('Profile load failed after retrying.', lastError)
    setUser(authUser)
    // Keep a previously loaded profile during a temporary refresh outage. A
    // different account must never inherit the former user's permissions.
    if (loadedProfileUserId.current !== authUser.id) {
      setProfile(null)
      setRole(null)
    }
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      const stored = readImpersonation()
      if (stored && session?.user?.id !== stored.target.id) {
        storeImpersonation(null)
        setImpersonation(null)
      }
      loadProfile(session?.user ?? null).finally(() => setLoading(false))
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === 'INITIAL_SESSION') return
        loadProfile(session?.user ?? null)
      }
    )

    return () => subscription.unsubscribe()
  }, [loadProfile])

  const closeImpersonationTab = useCallback(async (
    notifyServer = true,
    reason = 'returned',
  ) => {
    const current = readImpersonation()
    if (!current || stoppingImpersonation.current) return
    stoppingImpersonation.current = true
    try {
      if (notifyServer) {
        await endImpersonation(current.sessionId, reason).catch(() => undefined)
      }
      await supabase.auth.signOut().catch(() => undefined)
      storeImpersonation(null)
      setImpersonation(null)
      window.close()
      window.setTimeout(() => {
        if (!window.closed) window.location.replace('/')
      }, 150)
    } finally {
      stoppingImpersonation.current = false
    }
  }, [])

  useEffect(() => {
    if (!impersonation) return undefined

    const expiry = new Date(impersonation.expiresAt).getTime()
    const expiryDelay = expiry - Date.now()
    if (!Number.isFinite(expiry) || expiryDelay <= 0) {
      void closeImpersonationTab(true, 'expired')
      return undefined
    }

    const verify = async () => {
      if (expiry <= Date.now()) {
        await closeImpersonationTab(true, 'expired')
        return
      }
      try {
        const result = await checkImpersonation(impersonation.sessionId)
        if (!result.active) {
          await closeImpersonationTab(false)
        }
      } catch {
        // A transient connectivity error must not discard either session. The
        // hard local expiry still guarantees that impersonation ends on time.
      }
    }

    void verify()
    const expiryTimeout = window.setTimeout(
      () => void closeImpersonationTab(true, 'expired'),
      expiryDelay,
    )
    const interval = window.setInterval(() => void verify(), 60_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void verify()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(expiryTimeout)
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [closeImpersonationTab, impersonation])

  async function startImpersonation(targetUserId) {
    if (role !== 'superadmin') throw new Error('Super-admin access is required.')
    if (impersonation) throw new Error('Return to the administrator account before starting another impersonation.')
    return beginImpersonation(targetUserId)
  }

  const acceptImpersonation = useCallback(async (issued) => {
    const stored = {
      sessionId: issued.sessionId,
      expiresAt: issued.expiresAt,
      target: issued.target,
      impersonator: issued.impersonator,
    }

    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: issued.tokenHash,
      type: issued.verificationType,
    })
    if (error || !data.session) {
      throw error || new Error('The temporary user session was not created.')
    }
    storeImpersonation(stored)
    setImpersonation(stored)
    return issued.target
  }, [])

  async function signIn(emailOrUsername, password) {
    let email = emailOrUsername
    if (!emailOrUsername.includes('@')) {
      // Resolve username → email via security-definer RPC (bypasses RLS for anon)
      const { data: resolvedEmail, error: lookupError } = await supabase
        .rpc('get_email_by_username', { p_username: emailOrUsername.trim() })
      if (lookupError || !resolvedEmail) throw new Error('No account found with that username.')
      email = resolvedEmail
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    return data
  }

  async function signInWithMagicLink(email) {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    })
    if (error) throw error
  }

  async function signUp(email, password, fullName, jobTitle = '', role = 'client', username = '', position = '') {
    validatePassword(password)

    // Self-service sign-up may NEVER mint a privileged account. Even though the
    // database trigger (handle_new_user) clamps this server-side, we also clamp
    // here so the public client can only ever request a non-privileged role.
    // Consultant / superadmin accounts are created exclusively via the
    // superadmin-gated create-user Edge Function.
    const safeRole = role === 'employee' ? 'employee' : 'client'

    // transformation@dbn.com.na is a shared inbox used by multiple people at
    // that org. Supabase Auth requires unique emails, so when this exact
    // address is submitted we silently mint a numbered variant
    // (transformation1@dbn.com.na, transformation2@..., ...) behind the
    // scenes so each person still gets their own account. The user always
    // just types the shared address.
    const trimmedEmail = email.trim()
    const isSharedInbox = trimmedEmail.toLowerCase() === 'transformation@dbn.com.na'
    const [local, domain] = trimmedEmail.split('@')

    let signupEmail = trimmedEmail
    let data, error
    for (let n = 0; n <= 50; n++) {
      if (n > 0) signupEmail = `${local}${n}@${domain}`
      ;({ data, error } = await supabase.auth.signUp({
        email: signupEmail,
        password,
        options: {
          data: { full_name: fullName, job_title: jobTitle, role: safeRole, username, position },
        },
      }))
      const alreadyExists = (error && /already registered/i.test(error.message)) ||
        (data?.user && data.user.identities && data.user.identities.length === 0)
      if (!alreadyExists) {
        if (error) throw error
        break
      }
      if (!isSharedInbox) {
        throw new Error('An account with this email already exists. Please sign in instead.')
      }
      if (n === 50) throw new Error('Could not create account. Please try again.')
    }

    // No email verification step: sign the user in immediately after sign-up.
    // (This requires "Confirm email" to be turned OFF in the Supabase Auth settings.)
    if (data.session) return data
    const signInResult = await supabase.auth.signInWithPassword({ email: signupEmail, password })
    if (signInResult.error) throw signInResult.error
    return signInResult.data
  }

  async function updateProfile(updates) {
    if (!user) throw new Error('Not authenticated')
    // Privilege-sensitive columns can never be changed by the user editing their
    // own profile. These are owned by superadmins (via the create-user Edge
    // Function / admin tools) and enforced again by RLS + a DB trigger.
    // Stripping them here is defence-in-depth so the UI never even attempts it.
    const {
      role,
      org_id,
      active,
      id,
      email,
      must_change_password,
      temporary_password_issued_at,
      onboarding_completed_at,
      onboarding_email_message_id,
      onboarding_email_sent_at,
      ...safeUpdates
    } = updates || {}
    void role; void org_id; void active; void id; void email
    void must_change_password; void temporary_password_issued_at
    void onboarding_completed_at; void onboarding_email_message_id
    void onboarding_email_sent_at
    const { data, error } = await supabase
      .from('profiles').update(safeUpdates).eq('id', user.id).select().single()
    if (error) throw error
    setProfile(data)
    return data
  }

  async function resetPasswordForEmail(email) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    if (error) throw error
  }

  async function updatePassword(newPassword) {
    validatePassword(newPassword)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) throw error

    if (user && profile?.must_change_password) {
      const { data, error: profileError } = await supabase
        .from('profiles')
        .update({
          must_change_password: false,
          temporary_password_issued_at: null,
          onboarding_completed_at: new Date().toISOString(),
        })
        .eq('id', user.id)
        .select()
        .single()
      if (profileError) throw profileError
      setProfile(data)
    }
  }

  async function completeTemporaryPasswordChange(newPassword) {
    if (!user) throw new Error('Not authenticated')
    validatePassword(newPassword)

    const { error: passwordError } = await supabase.auth.updateUser({
      password: newPassword,
    })
    if (passwordError) throw passwordError

    const { data, error: profileError } = await supabase
      .from('profiles')
      .update({
        must_change_password: false,
        temporary_password_issued_at: null,
        onboarding_completed_at: new Date().toISOString(),
      })
      .eq('id', user.id)
      .select()
      .single()

    if (profileError) throw profileError
    setProfile(data)
    return data
  }

  async function signOut() {
    const current = readImpersonation()
    if (current) {
      await endImpersonation(current.sessionId, 'sign_out').catch(() => undefined)
      storeImpersonation(null)
      setImpersonation(null)
    }
    await supabase.auth.signOut()
    setUser(null); setProfile(null); setRole(null)
    if (current && window.name === 'culturexe-impersonation-tab') {
      window.close()
      window.setTimeout(() => {
        if (!window.closed) window.location.replace('/')
      }, 150)
    }
  }

  return (
    <AuthContext.Provider value={{ user, profile, role, loading, impersonation, startImpersonation, acceptImpersonation, stopImpersonation: closeImpersonationTab, signIn, signInWithMagicLink, signUp, updateProfile, resetPasswordForEmail, updatePassword, completeTemporaryPasswordChange, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}
