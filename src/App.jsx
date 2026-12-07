import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { OrganisationScopeProvider } from './context/OrganisationScopeContext'
import { ToastProvider } from './components/Toast.tsx'
import ErrorBoundary from './components/ErrorBoundary'
import ProtectedRoute from './components/ProtectedRoute'
import RequireMfa from './routes/guards/RequireMfa'
import RequireClientEmailMfa from './routes/guards/RequireClientEmailMfa'
import { TooltipProvider } from './components/ui/tooltip'
import AppUpdatePrompt from './components/AppUpdatePrompt'
import Home            from './pages/Home'
import Login           from './pages/Login'
import Signup          from './pages/Signup'
import AdminRegister   from './pages/AdminRegister'
import Assessment      from './pages/Assessment'
import OpenAssessmentEntry from './pages/OpenAssessmentEntry'
import ForgotPassword  from './pages/ForgotPassword'
import ResetPassword   from './pages/ResetPassword'
import ChangeTemporaryPassword from './pages/ChangeTemporaryPassword'
import ConsultantPortal from './portals/ConsultantPortal'
import ClientPortal     from './features/client/pages/ClientPortal'
import OrganisationOwnerPortal from './features/organisation-owner/pages/OrganisationOwnerPortal'
import HowToGuide      from './pages/HowToGuide'
import BugReportProvider from './features/bug-reporting/components/BugReportProvider'
import FeatureRequestProvider from './features/feature-requests/components/FeatureRequestProvider'
import AutomaticErrorReporter from './features/bug-reporting/components/AutomaticErrorReporter'
import ImpersonationBanner from './features/impersonation/ImpersonationBanner'
import ImpersonationSessionPage from './features/impersonation/ImpersonationSessionPage'

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <ImpersonationBanner>
            <TooltipProvider>
              <AppUpdatePrompt />
              <BrowserRouter>
                <AutomaticErrorReporter />
                <ErrorBoundary>
                <Routes>
                <Route path="/"               element={<Home />} />
                <Route path="/login"          element={<Login />} />
                <Route path="/signup"         element={<Signup />} />
                <Route path="/admin-register" element={<AdminRegister />} />
                <Route path="/impersonation-session" element={<ImpersonationSessionPage />} />

              <Route path="/app" element={
                <ProtectedRoute requiredRole={['consultant', 'superadmin']}>
                  <RequireMfa>
                    <OrganisationScopeProvider>
                      <ConsultantPortal />
                    </OrganisationScopeProvider>
                  </RequireMfa>
                </ProtectedRoute>
              } />

              <Route path="/client" element={
                <ProtectedRoute requiredRole={['client', 'superadmin']}>
                  <RequireClientEmailMfa>
                    <ClientPortal />
                  </RequireClientEmailMfa>
                </ProtectedRoute>
              } />

              <Route path="/organisation" element={
                <ProtectedRoute requiredRole={['organisation_owner']} allowSuperadmin={false}>
                  <RequireClientEmailMfa>
                    <OrganisationOwnerPortal />
                  </RequireClientEmailMfa>
                </ProtectedRoute>
              } />

              <Route path="/assess/:token"  element={<Assessment />} />
              <Route path="/assess/open/:openToken" element={<OpenAssessmentEntry />} />
              <Route path="/app/surveys/:surveyId/preview" element={
                <ProtectedRoute requiredRole={['superadmin']}>
                  <RequireMfa>
                    <Assessment previewMode />
                  </RequireMfa>
                </ProtectedRoute>
              } />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/change-temporary-password" element={<ChangeTemporaryPassword />} />
              <Route path="/how-to-guide" element={<HowToGuide />} />
                </Routes>
                <BugReportProvider />
                <FeatureRequestProvider />
                </ErrorBoundary>
              </BrowserRouter>
            </TooltipProvider>
          </ImpersonationBanner>
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}
