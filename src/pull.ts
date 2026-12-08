export const PULL_MAX = 110
export const PULL_THRESHOLD = 64
export const PULL_SLOP = 10

export function pullOffset(dy: number): number {
  return dy <= 0 ? 0 : Math.min(PULL_MAX, dy * 0.5)
}

export function pullReady(offset: number): boolean {
  return offset >= PULL_THRESHOLD
}

export function pullDirection(dx: number, dy: number): 'pull' | 'other' | null {
  if (Math.abs(dx) < PULL_SLOP && Math.abs(dy) < PULL_SLOP) return null
  return dy > Math.abs(dx) ? 'pull' : 'other'
}
