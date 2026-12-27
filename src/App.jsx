import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { AdminProvider } from './context/AdminContext'
import { ToastProvider } from './context/ToastContext'
import { ThemeProvider } from './context/ThemeContext'
import { NotificationProvider } from './context/NotificationContext'
import { CurrencyProvider } from './context/CurrencyContext'
import { DesktopModeProvider } from './context/DesktopModeContext'
import LoadingSpinner from './components/LoadingSpinner'
import ErrorBoundary from './components/ErrorBoundary'
import ConfigErrorScreen from './components/ConfigErrorScreen'
import { isSupabaseConfigured, missingSupabaseEnvVars } from './lib/supabaseClient'


const Login        = lazy(() => import('./pages/Login'))
const Signup       = lazy(() => import('./pages/Signup'))
const Dashboard    = lazy(() => import('./pages/Dashboard'))
const Transactions = lazy(() => import('./pages/Transactions'))
const LoanManagementPage = lazy(() => import('./pages/LoanManagementPage'))
const LoanDetailsPage = lazy(() => import('./pages/LoanDetailsPage'))
const NotesVaultPage = lazy(() => import('./pages/NotesVaultPage'))
const PlanningPage = lazy(() => import('./pages/PlanningPage'))
const InvestmentsPage = lazy(() => import('./pages/InvestmentsPage'))
const Reports      = lazy(() => import('./pages/Reports'))
const AiCopilotPage = lazy(() => import('./pages/AiCopilotPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const SharedTripPage = lazy(() => import('./pages/SharedTripPage'))

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-slate-950">
        <LoadingSpinner text="Loading..." />
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return children
}

function PageSuspense({ children }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-slate-950">
          <LoadingSpinner text="Loading page..." />
        </div>
      }
    >
      {children}
    </Suspense>
  )
}

function AppRoutes() {
  return (
    <PageSuspense>
      <Routes>
        <Route path="/login"  element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/shared-trip/:shareToken" element={<SharedTripPage />} />
        <Route path="/splitwise/share/:shareToken" element={<SharedTripPage />} />

        {/* 6 Primary Sections + Secondary Settings */}
        <Route path="/"                   element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/dashboard"          element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/transactions"       element={<ProtectedRoute><Transactions /></ProtectedRoute>} />
        <Route path="/loans"              element={<ProtectedRoute><LoanManagementPage /></ProtectedRoute>} />
        <Route path="/loans/:loanId"      element={<ProtectedRoute><LoanDetailsPage /></ProtectedRoute>} />
        <Route path="/notes"              element={<ProtectedRoute><NotesVaultPage /></ProtectedRoute>} />
        <Route path="/planning"           element={<ProtectedRoute><PlanningPage /></ProtectedRoute>} />
        <Route path="/investments"        element={<ProtectedRoute><InvestmentsPage /></ProtectedRoute>} />
        <Route path="/reports"            element={<ProtectedRoute><Reports /></ProtectedRoute>} />
        <Route path="/ai-copilot"         element={<ProtectedRoute><AiCopilotPage /></ProtectedRoute>} />
        <Route path="/settings"           element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />

        {/* Backward-Compatible Aliases Mapped Directly into Consolidated Hubs */}
        <Route path="/past-expenses"      element={<ProtectedRoute><Transactions initialTab="archive" /></ProtectedRoute>} />
        <Route path="/statements"         element={<ProtectedRoute><Transactions initialTab="statements" /></ProtectedRoute>} />
        <Route path="/budgets"            element={<ProtectedRoute><PlanningPage initialTab="budgets" /></ProtectedRoute>} />
        <Route path="/goals"              element={<ProtectedRoute><PlanningPage initialTab="goals" /></ProtectedRoute>} />
        <Route path="/debts"              element={<ProtectedRoute><PlanningPage initialTab="debts" /></ProtectedRoute>} />
        <Route path="/bills"              element={<ProtectedRoute><PlanningPage initialTab="bills" initialRemindersMode="bills" /></ProtectedRoute>} />
        <Route path="/reminders"          element={<ProtectedRoute><PlanningPage initialTab="bills" initialRemindersMode="reminders" /></ProtectedRoute>} />
        <Route path="/splitwise"          element={<ProtectedRoute><PlanningPage initialTab="splitwise" /></ProtectedRoute>} />
        <Route path="/mutual-funds"       element={<ProtectedRoute><InvestmentsPage initialTab="portfolio" /></ProtectedRoute>} />
        <Route path="/sips"               element={<ProtectedRoute><InvestmentsPage initialTab="sips" /></ProtectedRoute>} />
        <Route path="/net-worth"          element={<ProtectedRoute><InvestmentsPage initialTab="net-worth" /></ProtectedRoute>} />
        <Route path="/financial-planning" element={<ProtectedRoute><Reports initialTab="planning" /></ProtectedRoute>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </PageSuspense>
  )
}


export default function App() {
  if (!isSupabaseConfigured) {
    return (
      <ErrorBoundary>
        <ThemeProvider>
          <ConfigErrorScreen missingVars={missingSupabaseEnvVars} />
        </ThemeProvider>
      </ErrorBoundary>
    )
  }

  return (
    <ErrorBoundary>
      <DesktopModeProvider>
        <ThemeProvider>
          <BrowserRouter>
            <ToastProvider>
              <CurrencyProvider>
                <AuthProvider>
                  <NotificationProvider>
                    <AdminProvider>
                      <AppRoutes />
                    </AdminProvider>
                  </NotificationProvider>
                </AuthProvider>
              </CurrencyProvider>
            </ToastProvider>
          </BrowserRouter>
        </ThemeProvider>
      </DesktopModeProvider>
    </ErrorBoundary>
  )
}


