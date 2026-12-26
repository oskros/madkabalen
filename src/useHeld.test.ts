import { describe, expect, it, vi } from 'vitest'

const ref = { current: undefined as unknown }
vi.mock('react', () => ({ useRef: (v: unknown) => (ref.current === undefined && (ref.current = v), ref) }))
import { useHeld } from './useHeld'

describe('useHeld', () => {
  it('keeps the value from before the hold until it ends', () => {
    expect(useHeld('saved', false)).toBe('saved')
    expect(useHeld('optimistic', true)).toBe('saved')
    expect(useHeld('with id', true)).toBe('saved')
    expect(useHeld('with id', false)).toBe('with id')
  })
})
