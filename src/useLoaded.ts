import { useEffect, useState, type DependencyList } from 'react'

export function useLoaded<T>(load: () => Promise<T> | null, deps: DependencyList, initial: T, failed?: (prev: T) => T): T {
  const [value, setValue] = useState<T>(initial)
  useEffect(() => {
    const loading = load()
    if (!loading) return
    let live = true
    loading.then((v) => live && setValue(() => v)).catch(() => live && failed && setValue(failed))
    return () => {
      live = false
    }
  }, deps)
  return value
}
