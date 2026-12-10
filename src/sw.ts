/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { clientsClaim } from 'workbox-core'
import { pickWindow, pushMessage, type PushMessage } from './pushMessage'

declare let self: ServiceWorkerGlobalScope

self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)
registerRoute(new NavigationRoute(createHandlerBoundToURL(`${import.meta.env.BASE_URL}index.html`), { denylist: [/\/madmatik\.html$/] }))

self.addEventListener('push', (event) => {
  const m = pushMessage(event.data?.text())
  event.waitUntil(
    self.registration.showNotification(m.title, {
      body: m.body,
      tag: m.tag,
      data: m,
      icon: `${import.meta.env.BASE_URL}pwa-192.png`,
      badge: `${import.meta.env.BASE_URL}badge-96.png`,
      lang: 'da',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const hash = (event.notification.data as PushMessage | undefined)?.url ?? '#madplan'
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = pickWindow(windows, import.meta.env.BASE_URL)
      if (open) {
        open.postMessage({ type: 'open', hash })
        await open.focus()
        return
      }
      await self.clients.openWindow(`${import.meta.env.BASE_URL}${hash}`)
    })(),
  )
})
