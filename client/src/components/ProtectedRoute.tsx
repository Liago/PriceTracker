import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

/**
 * Le pagine riservate. Chi non è entrato e apre la radice vede la landing
 * pubblica (`guest`); su qualunque altra pagina riservata va all'accesso.
 */
export default function ProtectedRoute({ children, guest }: { children: ReactNode; guest?: ReactNode }) {
  const { user } = useAuth()
  const { pathname } = useLocation()

  if (!user) {
    if (guest && pathname === '/') return guest
    return <Navigate to="/login" replace />
  }

  return children
}
