import { createContext, useEffect, useState, useSyncExternalStore } from 'react'
import { getSession, refreshSession, subscribe, signIn, signOut, errorOf } from '../services/api'
import { useQueryClient } from '@tanstack/react-query'
export const AuthContext = createContext(null)
export function AuthProvider({ children }) {
  const session = useSyncExternalStore(subscribe, getSession)
  const [status, setStatus] = useState({ loading: true })
  const queryClient = useQueryClient()
  async function restore() {
    setStatus({ loading: true })
    try {
      await refreshSession()
      setStatus({ loading: false })
    } catch (error) {
      setStatus({ loading: false, error: error.response?.status === 401 ? null : errorOf(error) })
    }
  }
  useEffect(() => {
    restore()
  }, [])
  async function logout() {
    await signOut()
    queryClient.clear()
  }
  return (
    <AuthContext.Provider
      value={{ session, user: session?.user, ...status, restore, signIn, logout }}
    >
      {children}
    </AuthContext.Provider>
  )
}
