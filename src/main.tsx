import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import 'react-day-picker/style.css'
import App from './App.tsx'
import { AuthGate } from './auth/AuthGate.tsx'

const nativeFetch = window.fetch.bind(window)
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const requestUrl = input instanceof Request ? new URL(input.url) : new URL(input instanceof URL ? input.href : input, window.location.href)
  if (requestUrl.origin !== window.location.origin || !requestUrl.pathname.startsWith('/api/')) return nativeFetch(input, init)
  const headers = new Headers(input instanceof Request ? input.headers : undefined)
  new Headers(init?.headers).forEach((value, key) => headers.set(key, value))
  try {
    const tenantId = localStorage.getItem('fllatech-money-active-tenant')
    if (tenantId) headers.set('X-Tenant-Id', tenantId)
    const supportToken = sessionStorage.getItem('fllatech-platform-support-token')
    if (supportToken) headers.set('X-Support-Session', supportToken)
  } catch { /* A request without an explicit tenant is rejected by the API. */ }
  return nativeFetch(input, { ...init, headers })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate>{user => <App authUser={user} />}</AuthGate>
  </StrictMode>,
)
