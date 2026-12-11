import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'
import { reloadWhenHidden } from './swReload'

function page(visibilityState: DocumentVisibilityState) {
  const target = new EventTarget()
  const doc = {
    visibilityState,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
  }
  const show = (v: DocumentVisibilityState) => {
    doc.visibilityState = v
    target.dispatchEvent(new Event('visibilitychange'))
  }
  return { doc: doc as unknown as Document, show }
}

describe('reloadWhenHidden', () => {
  it('waits while the app is on screen, then reloads once it is left', () => {
    const { doc, show } = page('visible')
    const reload = vi.fn()
    reloadWhenHidden(doc, reload)
    expect(reload).not.toHaveBeenCalled()
    show('visible')
    expect(reload).not.toHaveBeenCalled()
    show('hidden')
    show('visible')
    show('hidden')
    expect(reload).toHaveBeenCalledTimes(1)
  })
  it('reloads at once when nobody is looking', () => {
    const reload = vi.fn()
    reloadWhenHidden(page('hidden').doc, reload)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('ErrorBoundary', () => {
  it('shows the app until something throws', () => {
    expect(renderToStaticMarkup(<ErrorBoundary><p>Madplan</p></ErrorBoundary>)).toBe('<p>Madplan</p>')
  })
  it('shows a reload button instead of a blank screen after a crash', () => {
    const boundary = new ErrorBoundary({ children: <p>Madplan</p> })
    boundary.state = ErrorBoundary.getDerivedStateFromError()
    const html = renderToStaticMarkup(boundary.render())
    expect(html).toContain('Noget gik galt.')
    expect(html).toContain('>Genindlæs</button>')
    expect(html).not.toContain('Madplan')
  })
})
