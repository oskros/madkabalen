import '@fontsource-variable/schibsted-grotesk'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { pushMessage } from './pushMessage'

registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update()
    })
    setInterval(() => registration.update(), 60 * 60 * 1000)
  },
})

navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type === 'open') location.hash = pushMessage(JSON.stringify({ url: e.data.hash })).url
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
