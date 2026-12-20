import { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useUser } from '../context/UserContext'

/**
 * Renders its children only for admins. Everyone else is redirected before
 * the children render, so the lazily loaded admin chunk is never even
 * downloaded. The rules refuse the admin data reads anyway.
 */
export default function AdminGate({ children }: { children: ReactNode }) {
  const { user, isAdmin } = useUser()
  if (!user) return <Navigate to="/login" replace />
  if (!isAdmin) return <Navigate to="/terminal" replace />
  return <>{children}</>
}
