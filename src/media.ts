import { useEffect, useState } from 'react'

export const wideQuery = '(min-width: 760px)'

export function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(wideQuery).matches)
  useEffect(() => {
    const m = window.matchMedia(wideQuery)
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}
