import { describe, expect, it } from 'vitest'
import { pullDirection, PULL_MAX, pullOffset, pullReady, PULL_THRESHOLD } from './pull'

describe('pull to refresh', () => {
  it('follows the finger at half speed up to a cap', () => {
    expect(pullOffset(-20)).toBe(0)
    expect(pullOffset(40)).toBe(20)
    expect(pullOffset(1000)).toBe(PULL_MAX)
  })

  it('fires only past the threshold', () => {
    expect(pullReady(pullOffset(PULL_THRESHOLD * 2 - 2))).toBe(false)
    expect(pullReady(pullOffset(PULL_THRESHOLD * 2))).toBe(true)
  })

  it('waits for a clear direction and only pulls straight down', () => {
    expect(pullDirection(3, 5)).toBeNull()
    expect(pullDirection(2, 30)).toBe('pull')
    expect(pullDirection(30, 20)).toBe('other')
    expect(pullDirection(0, -30)).toBe('other')
  })
})
