import { useEffect, useRef } from 'react'

export function useOverviewBack(overviewHash: string, onOverview: boolean) {
  const fromOverview = useRef(false)
  useEffect(() => {
    if (onOverview) fromOverview.current = false
  }, [onOverview])
  return {
    markFromOverview: () => {
      fromOverview.current = true
    },
    cameFromOverview: () => fromOverview.current,
    goBack: () => {
      if (fromOverview.current) history.back()
      else location.replace(overviewHash)
    },
  }
}
