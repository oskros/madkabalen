export const pullMax = 110
export const pullThreshold = 64
export const pullSlop = 10

export function pullOffset(dy: number): number {
  return dy <= 0 ? 0 : Math.min(pullMax, dy * 0.5)
}

export function pullReady(offset: number): boolean {
  return offset >= pullThreshold
}

export function pullDirection(dx: number, dy: number): 'pull' | 'other' | null {
  if (Math.abs(dx) < pullSlop && Math.abs(dy) < pullSlop) return null
  return dy > Math.abs(dx) ? 'pull' : 'other'
}
