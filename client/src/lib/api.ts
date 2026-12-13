export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api'
export function getToken() { return sessionStorage.getItem('researchseal_token') }
export function setToken(token: string | null) { token ? sessionStorage.setItem('researchseal_token', token) : sessionStorage.removeItem('researchseal_token') }
export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {})
  if (!(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(`${API_URL}${path}`, { ...options, headers })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || data.message || `Request gagal (${response.status})`)
  return data as T
}
