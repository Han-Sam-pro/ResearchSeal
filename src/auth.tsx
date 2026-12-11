import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { api, setToken, getToken } from './lib/api'

type User = { id: string; full_name: string; email: string; role: 'researcher' | 'reviewer' | 'admin' }
type AuthContextType = { user: User | null; loading: boolean; login: (email: string, password: string) => Promise<void>; register: (full_name: string, email: string, password: string) => Promise<void>; logout: () => void }
const AuthContext = createContext<AuthContextType | null>(null)
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => { if (getToken()) api<{user:User}>('/auth/me').then(d => setUser(d.user)).catch(() => setToken(null)).finally(() => setLoading(false)); else setLoading(false) }, [])
  const login = async (email: string, password: string) => { const d = await api<{token:string;user:User}>('/auth/login', { method:'POST', body:JSON.stringify({email,password}) }); setToken(d.token); setUser(d.user) }
  const register = async (full_name: string, email: string, password: string) => { await api('/auth/register', { method:'POST', body:JSON.stringify({full_name,email,password}) }); await login(email,password) }
  const logout = () => { setToken(null); setUser(null) }
  return <AuthContext.Provider value={{user,loading,login,register,logout}}>{children}</AuthContext.Provider>
}
export function useAuth() { const ctx = useContext(AuthContext); if (!ctx) throw new Error('AuthProvider missing'); return ctx }
