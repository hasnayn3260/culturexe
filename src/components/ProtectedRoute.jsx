import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

const ROLE_REDIRECTS = {
  consultant: '/app',
  superadmin: '/app',
  client:     '/client',
  organisation_owner: '/organisation',
  employee:   '/assess',
}

function LoadingScreen() {
  return (
    <div style={{
      height: '100vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      background: '#EEF5F9', gap: 16,
    }}>
      <div style={{
        width: 44, height: 44, borderRadius: '50%',
        border: '3px solid rgba(27,191,176,0.2)',
        borderTopColor: '#1BBFB0',
        animation: 'pr-spin 0.8s linear infinite',
      }} />
      <div style={{ fontSize: 13, color: '#8A9BB0', fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
        Loading…
      </div>
      <style>{`@keyframes pr-spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}

// requiredRole accepts a string or an array of strings.
// superadmin implicitly satisfies any 'consultant' requirement.
export default function ProtectedRoute({ children, requiredRole, allowSuperadmin = true }) {
  const { user, profile, role, loading } = useAuth()

  if (loading) return <LoadingScreen />
  if (!user)   return <Navigate to="/login" replace />
  if (profile?.must_change_password) {
    return <Navigate to="/change-temporary-password" replace />
  }

  if (requiredRole) {
    const allowed = Array.isArray(requiredRole) ? requiredRole : [requiredRole]

    // superadmin can access every protected route
    const hasSuperadminOverride = allowSuperadmin && role === 'superadmin'
    if (!hasSuperadminOverride && !allowed.includes(role)) {
      const redirect = role ? (ROLE_REDIRECTS[role] || '/login') : '/login'
      return <Navigate to={redirect} replace />
    }
  }

  return children
}
