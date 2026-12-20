import { useEffect, useState, type ComponentType, type CSSProperties } from 'react'
import { isAdmin } from './api'
import { Gear, Info, Party, Right, Sprout } from './icons'
import { Sheet } from './Sheet'
import { useRail } from './media'
import { EXPLAINER_TITLE } from './Explainer'
import { MENU_LABEL } from './TabBar'
import { settingsHash } from './route'
import './navMenu.css'

export type NavRow = { id: string; label: string; Icon: ComponentType; href?: string; onClick: () => void }

export function NavRows({ label, rows, className }: { label: string; rows: NavRow[]; className?: string }) {
  return (
    <nav aria-label={label} className={className}>
      <ul className="nav-rows">
        {rows.map(({ id, label: name, Icon, href, onClick }) => {
          const inner = <><Icon /><span className="nav-row-label">{name}</span><Right /></>
          return (
            <li key={id}>
              {href
                ? <a className="nav-row" href={href} onClick={onClick}>{inner}</a>
                : <button type="button" className="nav-row" aria-haspopup="dialog" onClick={onClick}>{inner}</button>}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

export type MenuItem = 'festmenuer' | 'indstillinger' | 'saeson' | 'explainer'

/** `admin` items are shown only to admins until they launch. */
export const MENU_ITEMS: { id: MenuItem; label: string; Icon: ComponentType; href?: string; admin?: boolean }[] = [
  { id: 'festmenuer', label: 'Festmenuer', Icon: Party, admin: true },
  { id: 'indstillinger', label: 'Indstillinger', Icon: Gear, href: settingsHash() },
  { id: 'saeson', label: 'Sæsonvarer', Icon: Sprout },
  { id: 'explainer', label: EXPLAINER_TITLE, Icon: Info },
]

const POP_W = 320

function railAnchor(): CSSProperties | undefined {
  const tab = document.querySelector('.menu-tab')
  if (!tab) return undefined
  const r = tab.getBoundingClientRect()
  return { '--pop-top': `${r.top}px`, '--pop-right': `${window.innerWidth - r.right - 8 - POP_W}px` } as CSSProperties
}

export function NavMenu({ onPick, onClose }: { onPick: (item: MenuItem) => void; onClose: () => void }) {
  const rail = useRail()
  const [anchor] = useState(() => (rail ? railAnchor() : undefined))
  const [admin, setAdmin] = useState(false)
  useEffect(() => {
    let live = true
    isAdmin().then((a) => live && setAdmin(a), () => {})
    return () => {
      live = false
    }
  }, [])
  const items = MENU_ITEMS.filter((item) => admin || !item.admin)
  return (
    <Sheet title={MENU_LABEL} onClose={onClose} className="nav-menu" pop={rail} popWidth={rail ? `${POP_W}px` : undefined} style={anchor}>
      <NavRows label={MENU_LABEL} rows={items.map(({ admin: _admin, ...item }) => ({ ...item, onClick: () => onPick(item.id) }))} />
    </Sheet>
  )
}
