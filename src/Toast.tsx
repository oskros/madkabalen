import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

export function useTimedValue<T>(ms = 4000) {
  const [value, setValue] = useState<T | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const show = useCallback((next: T | ((prev: T | null) => T)) => {
    clearTimeout(timer.current)
    setValue(next as T | ((prev: T | null) => T | null))
    timer.current = window.setTimeout(() => setValue(null), ms)
  }, [ms])
  const clear = useCallback(() => {
    clearTimeout(timer.current)
    setValue(null)
  }, [])
  return [value, show, clear] as const
}

export function Toast({ text, onAction, action = 'Fortryd', className, keepFocus }: { text: ReactNode; onAction: () => void; action?: string; className?: string; keepFocus?: boolean }) {
  return (
    <div className={`toast${className ? ` ${className}` : ''}`} role="status">
      <span>{text}</span>
      <button type="button" onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined} onClick={onAction}>{action}</button>
    </div>
  )
}
