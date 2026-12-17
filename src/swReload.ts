type Visibility = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>

/** A new version takes over while the app is out of sight, so a deploy never wipes what someone is in the middle of. */
export function reloadWhenHidden(doc: Visibility, reload: () => void) {
  if (doc.visibilityState === 'hidden') return reload()
  const onChange = () => {
    if (doc.visibilityState !== 'hidden') return
    doc.removeEventListener('visibilitychange', onChange)
    reload()
  }
  doc.addEventListener('visibilitychange', onChange)
}

export const NEW_VERSION_WAIT_MS = 10_000

type Registration = Pick<ServiceWorkerRegistration, 'update' | 'installing' | 'waiting'>

let registration: Registration | null = null
let newVersion = false

export function watchRegistration(reg: Registration | null) {
  registration = reg
}

/** A newer version has taken over and waits for the app to be left before it reloads. */
export function noteNewVersion() {
  newVersion = true
}

export const hasNewVersion = () => newVersion

/** Whether a newer version than the running one is out: asks the server once and waits briefly for it to take over. */
export async function checkNewVersion(waitMs = NEW_VERSION_WAIT_MS): Promise<boolean> {
  if (newVersion || !registration) return newVersion
  await registration.update().catch(() => {})
  const worker = registration.installing ?? registration.waiting
  if (!worker) return newVersion
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      worker.removeEventListener('statechange', onState)
      resolve(newVersion || worker.state === 'activated')
    }
    const onState = () => {
      if (worker.state === 'activated' || worker.state === 'redundant') finish()
    }
    const timer = setTimeout(finish, waitMs)
    worker.addEventListener('statechange', onState)
    onState()
  })
}
