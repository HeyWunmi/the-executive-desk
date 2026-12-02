import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
const AuthContext = createContext<{
  session: Session | null
  loading: boolean
  error: string | null
}>({ session: null, loading: true, error: null })
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!supabase) return
    let active = true
    let authEventReceived = false
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      if (!active) return
      authEventReceived = true
      setSession(next)
      setLoading(false)
      setError(null)
      if (event === 'PASSWORD_RECOVERY')
        window.location.replace('/reset-password')
    })
    supabase.auth
      .getSession()
      .then(({ data, error: failure }) => {
        if (!active || authEventReceived) return
        setSession(failure ? null : data.session)
        setError(
          failure ? 'Your session could not be restored. Please retry.' : null,
        )
        setLoading(false)
      })
      .catch(() => {
        if (active && !authEventReceived) {
          setError(
            'Unable to reach authentication. Check your connection and retry.',
          )
          setLoading(false)
        }
      })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])
  return (
    <AuthContext.Provider value={{ session, loading, error }}>
      {children}
    </AuthContext.Provider>
  )
}
export const useAuth = () => useContext(AuthContext)
