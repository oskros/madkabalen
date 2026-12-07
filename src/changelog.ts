export type Release = { version: string; date: string; summary: string; sections: { title: string; items: string[] }[] }

const heading = /^(\d+\.\d+\.\d+) - (\d{4}-\d{2}-\d{2})$/

export function parseChangelog(md: string): Release[] {
  const out: Release[] = []
  for (const block of md.split(/^## /m).slice(1)) {
    const [head, ...rest] = block.split('\n')
    const m = heading.exec(head.trim())
    if (!m) continue
    const release: Release = { version: m[1], date: m[2], summary: '', sections: [] }
    const summary: string[] = []
    for (const raw of rest) {
      const line = raw.trim()
      if (!line) continue
      if (line.startsWith('### ')) release.sections.push({ title: line.slice(4), items: [] })
      else if (line.startsWith('- ') && release.sections.length) release.sections.at(-1)!.items.push(line.slice(2))
      else if (!release.sections.length) summary.push(line)
    }
    release.summary = summary.join(' ')
    out.push(release)
  }
  return out
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return (pa[i] ?? 0) - (pb[i] ?? 0)
  return 0
}

export function unseen(releases: Release[], seen: string | null): Release[] {
  return releases.filter((r) => !seen || compareVersions(r.version, seen) > 0)
}

/** The newest release stays under the bell, greyed out once seen, until the person dismisses it. */
export function newsNotice(releases: Release[], seen: string | null, dismissed: string | null): { release: Release; unread: boolean } | null {
  const latest = releases[0]
  if (!latest || (dismissed && compareVersions(latest.version, dismissed) <= 0)) return null
  return { release: latest, unread: unseen([latest], seen).length > 0 }
}

export function boldParts(text: string): { text: string; bold: boolean }[] {
  return text.split('**').map((t, i) => ({ text: t, bold: i % 2 === 1 })).filter((p) => p.text)
}
