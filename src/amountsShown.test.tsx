import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AMOUNTS_KEY, useAmountsShown } from './amountsShown'

function Shown({ baked }: { baked: boolean }) {
  const [shown] = useAmountsShown('r1', baked)
  return <>{shown}</>
}

function storage(value: string | null) {
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === AMOUNTS_KEY ? value : null), setItem: () => {}, removeItem: () => {} })
}

afterEach(() => vi.unstubAllGlobals())

describe('useAmountsShown', () => {
  it('scales a dinner and keeps a baked good as the source gives it', () => {
    storage(null)
    expect(renderToStaticMarkup(<Shown baked={false} />)).toBe('scaled')
    expect(renderToStaticMarkup(<Shown baked />)).toBe('original')
  })
  it('remembers Original on the device, but not for baked goods', () => {
    storage('original')
    expect(renderToStaticMarkup(<Shown baked={false} />)).toBe('original')
    storage('scaled')
    expect(renderToStaticMarkup(<Shown baked />)).toBe('original')
  })
})
