import type { MouseEvent } from 'react'
import { Logo } from './Logo'
import { Book, Burger, Calendar, ChefHat, Checklist, Close } from './icons'
import { lastPage, markRecalled, tabHref, type Tab } from './route'
import { TAB_NAMES } from '../supabase/functions/chat/context'
import { closeSous } from './chatBus'
import { useRail } from './media'

const TABS = [
  { id: 'madplan', label: TAB_NAMES.madplan, Icon: Calendar },
  { id: 'lister', label: TAB_NAMES.lister, Icon: Checklist },
  { id: 'opskrifter', label: TAB_NAMES.opskrifter, Icon: Book },
] as const

export const MENU_LABEL = 'Menu'

export function leaveSous(e: MouseEvent<HTMLAnchorElement>) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  closeSous()
  location.replace(e.currentTarget.href)
}

/** `current` null: a page of the ☰ menu is open, so the ☰ tab is the current one and carries `page` as its label. */
export function TabBar({ current, page, onSous, sousOpen = false, onMenu, menuOpen = false }: { current: Tab | null; page?: string; onSous?: () => void; sousOpen?: boolean; onMenu: () => void; menuOpen?: boolean }) {
  const rail = useRail()
  const onTab = sousOpen && !rail ? leaveSous : undefined
  const links = TABS.map(({ id, label, Icon }) => {
    const last = lastPage(id)
    const href = tabHref(id, current, last)
    const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
      markRecalled(href, last)
      onTab?.(e)
    }
    return (
      <a key={id} className="tab" href={href} aria-label={label} title={label} aria-current={current === id ? 'page' : undefined} onClick={onClick}>
        <Icon />
        <span className="tab-label" aria-hidden="true">{label}</span>
      </a>
    )
  })
  return (
    <div className="bar">
      <nav className="tabs" aria-label="Hovedmenu">
        {links.slice(0, 2)}
        {onSous && (
          <button type="button" className="tab sous-tab" aria-label="Spørg Sous" aria-expanded={sousOpen} title={sousOpen ? 'Luk Sous' : 'Spørg Sous'} onClick={sousOpen ? closeSous : onSous}>
            <span className="sous-disc">
              <span className="sous-icon" aria-hidden="true"><ChefHat /></span>
              <span className="sous-icon" aria-hidden="true"><Close /></span>
            </span>
            <span className="tab-label" aria-hidden="true">{sousOpen ? 'Luk' : 'Sous'}</span>
          </button>
        )}
        {links.slice(2)}
        <button type="button" className="tab menu-tab" aria-label={MENU_LABEL} title={MENU_LABEL} aria-haspopup="dialog" aria-expanded={menuOpen} aria-current={current === null ? 'page' : undefined} onClick={() => {
          if (sousOpen && !rail) closeSous()
          onMenu()
        }}>
          <Burger />
          {current === null && page && <span className="tab-label tab-page" aria-hidden="true">{page}</span>}
        </button>
      </nav>
      <div className="bar-brand" role="img" aria-label="Madkabalen">
        <Logo />
        <span className="bar-brand-name" aria-hidden="true">Madkabalen</span>
      </div>
    </div>
  )
}
