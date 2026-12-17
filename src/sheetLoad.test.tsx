import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DbError, isSchemaMismatch, timeLimit, TimeLimitError } from './errors'

vi.mock('./api', () => ({}))
const { DetailFailed } = await import('./RecipeSheet')

afterEach(() => {
  vi.useRealTimers()
  vi.resetModules()
})

describe('isSchemaMismatch', () => {
  it('knows a missing function, column, table or grant', () => {
    for (const code of ['PGRST202', 'PGRST204', '42883', '42703', '42P01', '42501']) expect(isSchemaMismatch(new DbError('x', code))).toBe(true)
  })
  it('leaves network errors, timeouts and plain errors alone', () => {
    expect(isSchemaMismatch(new DbError('TypeError: Failed to fetch', ''))).toBe(false)
    expect(isSchemaMismatch(new DbError('canceling statement due to statement timeout', '57014'))).toBe(false)
    expect(isSchemaMismatch(new Error('PGRST202'))).toBe(false)
  })
})

describe('timeLimit', () => {
  it('passes an answer through', async () => {
    await expect(timeLimit(Promise.resolve(3), 1000)).resolves.toBe(3)
  })
  it('ends a request that never answers', async () => {
    vi.useFakeTimers()
    const ended = timeLimit(new Promise(() => {}), 1000)
    vi.advanceTimersByTime(1000)
    await expect(ended).rejects.toBeInstanceOf(TimeLimitError)
  })
})

type Listener = () => void
function worker(state: ServiceWorkerState) {
  const listeners = new Set<Listener>()
  const w = {
    state,
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
    become(s: ServiceWorkerState) {
      w.state = s
      for (const l of [...listeners]) l()
    },
  }
  return w
}

describe('checkNewVersion', () => {
  it('is false without a service worker', async () => {
    const { checkNewVersion } = await import('./swReload')
    await expect(checkNewVersion()).resolves.toBe(false)
  })
  it('is true at once when a new version already took over', async () => {
    const { checkNewVersion, noteNewVersion, hasNewVersion } = await import('./swReload')
    expect(hasNewVersion()).toBe(false)
    noteNewVersion()
    await expect(checkNewVersion()).resolves.toBe(true)
  })
  it('asks the server and is true once the new version activates', async () => {
    const { checkNewVersion, watchRegistration } = await import('./swReload')
    const w = worker('installing')
    const reg = { installing: null as unknown, waiting: null, update: vi.fn(async () => { reg.installing = w }) }
    watchRegistration(reg as unknown as ServiceWorkerRegistration)
    const found = checkNewVersion(10_000)
    await Promise.resolve()
    await Promise.resolve()
    w.become('activated')
    await expect(found).resolves.toBe(true)
    expect(reg.update).toHaveBeenCalledTimes(1)
  })
  it('is false when the server has nothing newer', async () => {
    const { checkNewVersion, watchRegistration } = await import('./swReload')
    watchRegistration({ installing: null, waiting: null, update: async () => undefined } as unknown as ServiceWorkerRegistration)
    await expect(checkNewVersion()).resolves.toBe(false)
  })
  it('gives up waiting on a new version that never activates', async () => {
    vi.useFakeTimers()
    const { checkNewVersion, watchRegistration } = await import('./swReload')
    watchRegistration({ installing: worker('installing'), waiting: null, update: async () => undefined } as unknown as ServiceWorkerRegistration)
    const found = checkNewVersion(500)
    await vi.advanceTimersByTimeAsync(500)
    await expect(found).resolves.toBe(false)
  })
})

describe('DetailFailed', () => {
  it('offers Prøv igen when the recipe did not load', () => {
    const html = renderToStaticMarkup(<DetailFailed failure="retry" onRetry={() => {}} onUpdate={() => {}} />)
    expect(html).toContain('role="alert"')
    expect(html).toContain('Kunne ikke hente opskriften.')
    expect(html).toContain('>Prøv igen</button>')
  })
  it('offers Opdatér when a newer version is out', () => {
    const html = renderToStaticMarkup(<DetailFailed failure="update" onRetry={() => {}} onUpdate={() => {}} />)
    expect(html).toContain('Ny version klar.')
    expect(html).toContain('>Opdatér</button>')
  })
})
