import type { ReactNode, Ref } from 'react'
import './collapse.css'

/** Content that folds open and shut. It stays mounted while shut, out of the tab order and the accessibility tree. */
export function Collapse({ open, id, ref, children }: { open: boolean; id?: string; ref?: Ref<HTMLDivElement>; children: ReactNode }) {
  return (
    <div ref={ref} id={id} className={`collapse${open ? ' open' : ''}`} inert={!open}>
      <div>{children}</div>
    </div>
  )
}
