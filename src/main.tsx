import '@fontsource-variable/schibsted-grotesk'
import './tokens.css'
import './base.css'
import './primitives.css'
import './styles.css'
import './select.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { ErrorBoundary } from './ErrorBoundary'
import { noteNewVersion, reloadWhenHidden, watchRegistration } from './swReload'
import { safeHash } from './pushMessage'
import { HOUR_MS } from './dates'
import { joinCodeIn, takeJoinCode } from './invite'
import { clearDelivered } from './delivered'
import { watchTheme } from './theme'

watchTheme()

registerSW({
  immediate: true,
  onNeedReload: () => {
    noteNewVersion()
    reloadWhenHidden(document, () => location.reload())
  },
  onRegisteredSW(_url, registration) {
    if (!registration) return
    watchRegistration(registration)
    void clearDelivered(registration)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return
      registration.update()
      void clearDelivered(registration)
    })
    setInterval(() => registration.update(), HOUR_MS)
  },
})

navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type === 'open') location.hash = safeHash(e.data.hash)
})

const shareScrollbarGutter = () => {
  const body = document.body
  document.documentElement.style.setProperty('--sb', `${(body.offsetWidth - body.clientWidth) / 2}px`)
}
shareScrollbarGutter()
window.addEventListener('resize', shareScrollbarGutter)

takeJoinCode()
window.addEventListener('hashchange', () => {
  if (!joinCodeIn('', location.hash)) return
  takeJoinCode()
  location.reload()
})

if (window.top === window.self) createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
