import { Fragment, useId, useState } from 'react'
import changelog from '../CHANGELOG.md?raw'
import { changeCount, headlines, newsNotice, parseChangelog, plainText, richParts, type Release } from './changelog'
import { Sheet } from './Sheet'
import { Collapse } from './Collapse'
import { Down } from './icons'
import './news.css'

export const releases = parseChangelog(changelog)
function useStored(key: string) {
  const [value, setValue] = useState(() => localStorage.getItem(key))
  const set = (v: string) => {
    localStorage.setItem(key, v)
    setValue(v)
  }
  return [value, set] as const
}

export function useNews() {
  const [seen, setSeen] = useStored('madplan-news-seen')
  const [dismissed, setDismissed] = useStored('madplan-news-dismissed')
  const latest = releases[0]?.version
  return {
    notice: newsNotice(releases, seen, dismissed),
    markSeen: () => latest && setSeen(latest),
    dismiss: () => latest && setDismissed(latest),
  }
}

function UiLabel({ path }: { path: string[] }) {
  return (
    <span className="news-ui">
      {path.map((label, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="news-ui-sep" aria-hidden="true">{SEP}</span>}
          <span className="news-ui-label">{label}</span>
        </Fragment>
      ))}
    </span>
  )
}

function Rich({ text }: { text: string }) {
  return <>{richParts(text).map((p, i) => (p.ui ? <UiLabel key={i} path={p.ui} /> : p.bold ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>))}</>
}

/** The no-break space keeps › with the label before it. */
const SEP = '\u00a0› '

const dateText = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' })

function ReleaseBody({ r }: { r: Release }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const n = changeCount(r)
  return (
    <>
      {r.highlights.length > 0 && (
        <ul className="news-highlights">
          {r.highlights.map((h, i) => <li key={i}><strong>{plainText(h.title)}</strong><span><Rich text={h.text} /></span></li>)}
        </ul>
      )}
      {n > 0 && (
        <>
          <button type="button" className="link-btn with-icon news-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            {n === 1 ? 'Se 1 ændring' : `Se alle ${n} ændringer`}<Down />
          </button>
          <Collapse id={id} open={open}>
            <div className="news-all">
              {r.sections.map((s) => (
                <section key={s.title} className="news-section" data-kind={s.title.toLowerCase()}>
                  <h4>{s.title}</h4>
                  <ul>
                    {s.items.map((item, i) => <li key={i}><Rich text={item} /></li>)}
                  </ul>
                </section>
              ))}
            </div>
          </Collapse>
        </>
      )}
    </>
  )
}

function OlderRelease({ r }: { r: Release }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className={`news-release${open ? ' open' : ''}`}>
      <button type="button" className="news-release-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className="news-version">{r.version}</span>
        <span className="news-gist">{headlines(r)}</span>
      </button>
      <Collapse id={id} open={open}>
        <div className="news-release-body"><ReleaseBody r={r} /></div>
      </Collapse>
    </div>
  )
}

export function NewsSheet({ onClose }: { onClose: () => void }) {
  const [latest, ...older] = releases
  return (
    <Sheet onClose={onClose} title="Nyheder" size="l" page>
      {!latest && <p className="hint">Intet nyt.</p>}
      {latest && (
        <article className="news-latest">
          <p className="news-meta">Version {latest.version}, {dateText(latest.date)}</p>
          <ReleaseBody r={latest} />
        </article>
      )}
      {older.length > 0 && (
        <div className="news-older">
          <h3>Tidligere versioner</h3>
          {older.map((r) => <OlderRelease key={r.version} r={r} />)}
        </div>
      )}
      <p className="hint news-foot">Appen er i test og kan ændre sig.</p>
    </Sheet>
  )
}
