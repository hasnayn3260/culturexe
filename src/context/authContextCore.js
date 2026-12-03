import { createContext, useContext } from 'react'

// Keep the context identity in a component-free module. This prevents Vite
// Fast Refresh from replacing the context object while consumers still hold
// the previous version during a provider edit.
export const AuthContext = createContext(null)

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>')
  return context
}
