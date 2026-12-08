import { Logo } from './Logo'
import { Book, Calendar, Checklist, Gear } from './icons'
import { lastPage, tabHref, type Tab } from './route'
import { TAB_NAMES } from '../supabase/functions/chat/context'

const TABS = [
  { id: 'madplan', label: TAB_NAMES.madplan, Icon: Calendar },
  { id: 'lister', label: TAB_NAMES.lister, Icon: Checklist },
  { id: 'opskrifter', label: TAB_NAMES.opskrifter, Icon: Book },
  { id: 'indstillinger', label: TAB_NAMES.indstillinger, Icon: Gear },
] as const

export function TabBar({ current }: { current: Tab }) {
  return (
    <div className="bar">
      <div className="bar-brand">
        <Logo />
        <span>Madplan</span>
      </div>
      <div className="bar-inner">
        <nav className="tabs">
          {TABS.map(({ id, label, Icon }) => (
            <a key={id} className="tab" href={tabHref(id, current, lastPage(id))} aria-label={label} title={label} aria-current={current === id ? 'page' : undefined}>
              <Icon />
              <span className="tab-label" aria-hidden="true">{label}</span>
            </a>
          ))}
        </nav>
      </div>
    </div>
  )
}
