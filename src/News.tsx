import { useState } from 'react'
import changelog from '../CHANGELOG.md?raw'
import { boldParts, newsNotice, parseChangelog, type Release } from './changelog'
import { Sheet } from './Sheet'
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

function Rich({ text }: { text: string }) {
  return <>{boldParts(text).map((p, i) => (p.bold ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>))}</>
}

const dateText = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' })

function ReleaseBody({ r }: { r: Release }) {
  return (
    <>
      <p className="news-summary"><Rich text={r.summary} /></p>
      {r.sections.map((s) => (
        <section key={s.title} className="news-section" data-kind={s.title.toLowerCase()}>
          <h4>{s.title}</h4>
          <ul>
            {s.items.map((item, i) => <li key={i}><Rich text={item} /></li>)}
          </ul>
        </section>
      ))}
    </>
  )
}

export function NewsSheet({ onClose }: { onClose: () => void }) {
  const [latest, ...older] = releases
  return (
    <Sheet onClose={onClose} label="Nyheder" className="news-sheet">
      <h2>Nyheder</h2>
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
          {older.map((r) => (
            <details key={r.version} className="news-release">
              <summary>
                <span className="news-version">{r.version}</span>
                <span className="news-gist"><Rich text={r.summary} /></span>
              </summary>
              <ReleaseBody r={r} />
            </details>
          ))}
        </div>
      )}
      <p className="hint news-foot">Appen er i test og kan ændre sig.</p>
    </Sheet>
  )
}
