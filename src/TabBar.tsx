import { Logo } from './Logo'
import { Book, Calendar, ChefHat, Checklist, Gear } from './icons'
import { lastPage, tabHref, type Tab } from './route'
import { TAB_NAMES } from '../supabase/functions/chat/context'

const TABS = [
  { id: 'madplan', label: TAB_NAMES.madplan, Icon: Calendar },
  { id: 'lister', label: TAB_NAMES.lister, Icon: Checklist },
  { id: 'opskrifter', label: TAB_NAMES.opskrifter, Icon: Book },
  { id: 'indstillinger', label: TAB_NAMES.indstillinger, Icon: Gear },
] as const

export function TabBar({ current, onSous, sousOpen = false }: { current: Tab; onSous?: () => void; sousOpen?: boolean }) {
  const links = TABS.map(({ id, label, Icon }) => (
    <a key={id} className="tab" href={tabHref(id, current, lastPage(id))} aria-label={label} title={label} aria-current={current === id ? 'page' : undefined}>
      <span className="tab-icon" aria-hidden="true"><Icon /></span>
      <span className="tab-label" aria-hidden="true">{label}</span>
    </a>
  ))
  return (
    <div className="bar">
      <nav className="tabs" aria-label="Hovedmenu">
        {links.slice(0, 2)}
        {onSous && (
          <button type="button" className="sous-btn" aria-label="Spørg Sous" aria-expanded={sousOpen} title="Spørg Sous" onClick={onSous}>
            <span className="sous-btn-icon" aria-hidden="true"><ChefHat /></span>
            <span className="sous-btn-label" aria-hidden="true">Sous</span>
          </button>
        )}
        {links.slice(2)}
      </nav>
      <div className="bar-brand" role="img" aria-label="Madkabalen">
        <Logo />
        <span className="bar-brand-name" aria-hidden="true">Madkabalen</span>
      </div>
    </div>
  )
}
