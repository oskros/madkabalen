import { useRef } from 'react'

/** The value as it was when `held` began, until it ends. */
export function useHeld<T>(value: T, held: boolean): T {
  const last = useRef(value)
  if (!held) last.current = value
  return last.current
}
