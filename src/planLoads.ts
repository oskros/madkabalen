/**
 * Keeps a reload of the plans from putting back what a save replaced. A load that started before a save is
 * dropped, a load asked for during a save waits for it, and `saveEnded` says when such a waiting load is due.
 */
export function planLoads() {
  let latest = 0
  let saving = 0
  let waiting = false
  return {
    start(): number | null {
      if (saving) {
        waiting = true
        return null
      }
      return ++latest
    },
    fresh: (ticket: number) => ticket === latest,
    saveStarted() {
      latest++
      saving++
    },
    saveEnded(): boolean {
      saving--
      if (saving || !waiting) return false
      waiting = false
      return true
    },
  }
}
