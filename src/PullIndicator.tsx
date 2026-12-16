import './pullIndicator.css'
import { pullReady, PULL_THRESHOLD } from './pull'
import type { Pull } from './usePull'

export function PullIndicator({ pull }: { pull: Pull }) {
  if (pull.phase === 'idle') return null
  return (
    <div
      className={`pull-ind${pull.phase === 'refreshing' ? ' busy' : ` pulling${pullReady(pull.offset) ? ' ready' : ''}`}`}
      style={{ transform: `translate(-50%, ${pull.phase === 'refreshing' ? PULL_THRESHOLD : pull.offset}px)` }}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" style={pull.phase === 'pulling' ? { transform: `rotate(${pull.offset * 3}deg)` } : undefined}>
        <path d="M20 12a8 8 0 1 1-2.34-5.66" />
        <path d="M20 4v4.5h-4.5" />
      </svg>
    </div>
  )
}
