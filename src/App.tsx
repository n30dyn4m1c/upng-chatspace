import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { UserProvider, useUser } from './context/UserContext'
import { ToastProvider } from './components/Toasts'
import Login from './pages/Login'
import Terminal from './pages/Terminal'
import AdminGate from './components/AdminGate'

// Moderators only: a separate chunk that regular users never download
const Admin = lazy(() => import('./pages/Admin'))

function LoadingScreen() {
  return (
    <>
      <div className="ambient" aria-hidden="true" />
      <div className="boot">
        <div className="boot-ring" aria-hidden="true" />
        <p>Establishing channel</p>
      </div>
    </>
  )
}

function AppRoutes() {
  const { user, loading } = useUser()

  if (loading) return <LoadingScreen />

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/terminal" replace /> : <Login />} />
        <Route path="/terminal" element={user ? <Terminal /> : <Navigate to="/login" replace />} />
        <Route
          path="/admin"
          element={
            <AdminGate>
              <Suspense fallback={<LoadingScreen />}>
                <Admin />
              </Suspense>
            </AdminGate>
          }
        />
        <Route path="*" element={<Navigate to={user ? '/terminal' : '/login'} replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default function App() {
  return (
    <UserProvider>
      <ToastProvider>
        <AppRoutes />
      </ToastProvider>
    </UserProvider>
  )
}
