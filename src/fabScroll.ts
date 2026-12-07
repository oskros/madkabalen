export type FabScroll = { hidden: boolean; anchor: number }

export function nextFab(s: FabScroll, y: number, atBottom: boolean, idle = false, threshold = 8): FabScroll {
  if (idle || atBottom || y <= 0) return { hidden: false, anchor: y }
  const d = y - s.anchor
  if (Math.abs(d) < threshold) return s
  return { hidden: d > 0, anchor: y }
}
