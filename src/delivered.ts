export async function clearDelivered(registration: Pick<ServiceWorkerRegistration, 'getNotifications'>): Promise<void> {
  try {
    for (const n of await registration.getNotifications()) n.close()
    await (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.()
  } catch {
    return
  }
}
