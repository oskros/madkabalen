export type Highlight = { title: string; text: string }
export type Release = { version: string; date: string; highlights: Highlight[]; sections: { title: string; items: string[] }[] }

/** Picked by hand at release time, written for families rather than listing every change: `- **Headline:** What you can now do.` */
export const HIGHLIGHTS = 'Højdepunkter'
const HIGHLIGHT_LINE = /^\*\*([^*]+):\*\* (.+)$/

const HEADING = /^(\d+\.\d+\.\d+) - (\d{4}-\d{2}-\d{2})$/

export function parseChangelog(md: string): Release[] {
  const out: Release[] = []
  for (const block of md.split(/^## /m).slice(1)) {
    const [head, ...rest] = block.split('\n')
    const m = HEADING.exec(head.trim())
    if (!m) continue
    const release: Release = { version: m[1], date: m[2], highlights: [], sections: [] }
    for (const raw of rest) {
      const line = raw.trim()
      if (!line) continue
      if (line.startsWith('### ')) release.sections.push({ title: line.slice(4), items: [] })
      else if (line.startsWith('- ') && release.sections.length) release.sections.at(-1)!.items.push(line.slice(2))
    }
    release.highlights = (release.sections.find((s) => s.title === HIGHLIGHTS)?.items ?? []).map((item) => {
      const m = HIGHLIGHT_LINE.exec(item)
      return m ? { title: m[1], text: m[2] } : { title: '', text: item }
    })
    release.sections = release.sections.filter((s) => s.title !== HIGHLIGHTS)
    out.push(release)
  }
  return out
}

export const headlines = (r: Release) => r.highlights.map((h) => plainText(h.title)).filter(Boolean).join(' · ')

export const changeCount = (r: Release) => r.sections.reduce((n, s) => n + s.items.length, 0)

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return (pa[i] ?? 0) - (pb[i] ?? 0)
  return 0
}

/** The newest release stays under the bell, greyed out once seen, until the person dismisses it. */
export function newsNotice(releases: Release[], seen: string | null, dismissed: string | null): { release: Release; unread: boolean } | null {
  const latest = releases[0]
  if (!latest || (dismissed && compareVersions(latest.version, dismissed) <= 0)) return null
  return { release: latest, unread: !seen || compareVersions(latest.version, seen) > 0 }
}

/** An on-screen label is written `[Vis kalorier]`, and the way to it `[Indstillinger › Appen › Vis kalorier]`. */
const MARKUP = /(\*\*[^*]+\*\*|\[[^\]]+\])/
export const PATH_SEP = ' › '

export type RichPart = { text: string; bold?: true; ui?: string[] }

export function richParts(text: string): RichPart[] {
  return text.split(MARKUP).filter(Boolean).map((t) => {
    if (t.startsWith('**') && t.endsWith('**') && t.length > 4) return { text: t.slice(2, -2), bold: true }
    if (t.startsWith('[') && t.endsWith(']') && t.length > 2) return { text: t.slice(1, -1), ui: t.slice(1, -1).split(PATH_SEP) }
    return { text: t }
  })
}

export const plainText = (text: string) => richParts(text).map((p) => p.text).join('')
