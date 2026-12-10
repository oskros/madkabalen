/** Writes one value at a time, skipping values that a newer one replaced while waiting. Resolves true for the newest value once it is written. */
export function latestWriter<T>(write: (value: T) => Promise<unknown>) {
  let running: Promise<void> | null = null
  let next: { value: T } | null = null
  let latest = 0
  return async (value: T): Promise<boolean> => {
    const mine = ++latest
    next = { value }
    running ??= (async () => {
      try {
        while (next) {
          const { value: v } = next
          next = null
          await write(v)
        }
      } catch (e) {
        next = null
        throw e
      } finally {
        running = null
      }
    })()
    await running
    return mine === latest
  }
}
