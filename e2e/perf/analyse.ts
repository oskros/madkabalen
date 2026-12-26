export type Marks = {
  tabs?: number
  tapNew?: number
  tapMake?: number
  makingShown?: number
  makingGone?: number
  dishes?: number
  stages: { text: string; t: number }[]
}

export type Wire = {
  method: string
  path: string
  query: string
  body: number
  /** Epoch ms; from the page's Resource Timing when clock is 'page', else from Playwright's request timing. */
  start: number
  end: number
  clock: 'page' | 'playwright'
  /** Request sent to first byte, only when the server allows cross-origin timing detail. */
  waitMs: number | null
  protocol: string | null
  status: number
  bytes: number
  decoded: number
  failed: string | null
  /** Response body of a 4xx/5xx, cut to 300 characters. */
  error: string | null
}

export type Raw = {
  target: string
  profile: string
  run: number
  cold: boolean
  round: string
  at: string
  days: number
  cpuSlowdown: number
  /** What happened on the database shortly before, e.g. a backup or view refresh (PERF_NOTE). */
  note: string
  app: string
  timeOrigin: number
  openedAt: number
  appReadyAt: number
  marks: Marks
  longtasks: { start: number; duration: number }[]
  wire: Wire[]
  dishes: string[]
  dinnerText?: string[]
  toast: string[]
  /** The app's error line when generation ended without a proposal, e.g. its timeout message. */
  failure: string | null
  errors: string[]
}

export type Call = {
  name: string
  method: string
  stage: string
  startMs: number
  endMs: number
  ms: number
  waitMs: number | null
  status: number
  bytes: number
  decoded: number
  failed: string | null
  error: string | null
}

export type Wave = { startMs: number; endMs: number; ms: number; gapBeforeMs: number; calls: string[]; longest: string }

export type Derived = {
  totalMs: number
  sheetMs: number | null
  appShellMs: number | null
  appReadyMs: number
  firstStageMs: number | null
  stages: { stage: string; startMs: number; ms: number }[]
  requests: number
  networkMs: number
  clientMs: number
  longTaskMs: number
  longTaskOffNetworkMs: number
  idleOffNetworkMs: number
  maxConcurrency: number
  waves: Wave[]
  calls: Call[]
  sheetCalls: Call[]
  afterCalls: Call[]
  failed: number
}

export type Run = Raw & { derived: Derived }

const r = (n: number) => Math.round(n)

/** "rpc/plan_candidates" or "plan_slots" or "auth:token". */
export function callName(w: Pick<Wire, 'path' | 'method'>) {
  const p = w.path.replace(/^\//, '')
  if (p.startsWith('rpc/')) return p
  if (w.path.startsWith('/auth') || p.startsWith('token') || p.startsWith('user')) return `auth:${p.split('?')[0]}`
  return `${w.method} ${p.split('?')[0]}`
}

function union(intervals: [number, number][]): [number, number][] {
  const out: [number, number][] = []
  for (const [s, e] of [...intervals].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1]
    if (last && s <= last[1]) last[1] = Math.max(last[1], e)
    else out.push([s, e])
  }
  return out
}

const total = (iv: [number, number][]) => iv.reduce((n, [s, e]) => n + (e - s), 0)

function clip(iv: [number, number][], from: number, to: number): [number, number][] {
  return iv.map(([s, e]) => [Math.max(s, from), Math.min(e, to)] as [number, number]).filter(([s, e]) => e > s)
}

function minus(a: [number, number][], b: [number, number][]): [number, number][] {
  const out: [number, number][] = []
  for (const [s0, e0] of a) {
    let pieces: [number, number][] = [[s0, e0]]
    for (const [s1, e1] of b) {
      pieces = pieces.flatMap(([s, e]) => {
        if (e1 <= s || s1 >= e) return [[s, e] as [number, number]]
        const keep: [number, number][] = []
        if (s1 > s) keep.push([s, s1])
        if (e1 < e) keep.push([e1, e])
        return keep
      })
    }
    out.push(...pieces)
  }
  return out
}

export function analyse(raw: Raw): Run {
  const { marks, timeOrigin } = raw
  const epoch = (t: number) => timeOrigin + t
  if (marks.tapMake === undefined) throw new Error('no Lav madplan tap recorded')
  const t0 = epoch(marks.tapMake)
  const endMark = Math.max(marks.makingGone ?? 0, marks.dishes ?? 0)
  if (!endMark) throw new Error('the making screen never closed')
  const done = epoch(endMark)
  const rel = (t: number) => r(t - t0)

  const stageAt = (t: number) => {
    let s = 'before'
    for (const st of marks.stages) if (epoch(st.t) <= t) s = st.text
    return t >= done ? 'after' : s
  }

  const call = (w: Wire): Call => ({
    name: callName(w),
    method: w.method,
    stage: stageAt(w.start),
    startMs: rel(w.start),
    endMs: rel(w.end),
    ms: r(w.end - w.start),
    waitMs: w.waitMs === null ? null : r(w.waitMs),
    status: w.status,
    bytes: w.bytes,
    decoded: w.decoded,
    failed: w.failed,
    error: w.error ?? null,
  })

  const sheetFrom = marks.tapNew !== undefined ? epoch(marks.tapNew) : t0
  const inWindow = raw.wire.filter((w) => w.start >= t0 && w.start < done)
  const calls = inWindow.map(call).sort((a, b) => a.startMs - b.startMs)
  const sheetCalls = raw.wire.filter((w) => w.start >= sheetFrom && w.start < t0).map(call)
  const afterCalls = raw.wire.filter((w) => w.start >= done).map(call)

  const net = union(clip(inWindow.map((w) => [w.start, w.end] as [number, number]), t0, done))
  const networkMs = total(net)
  const longs = union(clip(raw.longtasks.map((l) => [epoch(l.start), epoch(l.start + l.duration)] as [number, number]), t0, done))
  const longTaskMs = total(longs)
  const longOff = total(minus(longs, net))
  const clientMs = (done - t0) - networkMs

  const events = calls.flatMap((c) => [[c.startMs, 1], [c.endMs, -1]] as [number, number][]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let live = 0
  let maxConcurrency = 0
  for (const [, d] of events) maxConcurrency = Math.max(maxConcurrency, (live += d))

  const groups: Call[][] = []
  for (const c of calls) {
    const g = groups[groups.length - 1]
    if (g && c.startMs < Math.max(...g.map((x) => x.endMs))) g.push(c)
    else groups.push([c])
  }
  const waves: Wave[] = groups.map((g, i) => {
    const startMs = g[0].startMs
    const endMs = Math.max(...g.map((x) => x.endMs))
    const prevEnd = i ? Math.max(...groups[i - 1].map((x) => x.endMs)) : 0
    return { startMs, endMs, ms: endMs - startMs, gapBeforeMs: startMs - prevEnd, calls: g.map((x) => x.name), longest: [...g].sort((a, b) => b.ms - a.ms)[0].name }
  })

  const stageMarks = marks.stages.filter((s) => epoch(s.t) >= t0 && epoch(s.t) <= done)
  const stages = stageMarks.map((s, i) => ({
    stage: s.text,
    startMs: rel(epoch(s.t)),
    ms: r((i + 1 < stageMarks.length ? epoch(stageMarks[i + 1].t) : done) - epoch(s.t)),
  }))

  return {
    ...raw,
    derived: {
      totalMs: r(done - t0),
      sheetMs: marks.tapNew !== undefined ? r(marks.tapMake - marks.tapNew) : null,
      appShellMs: marks.tabs !== undefined ? r(marks.tabs) : null,
      appReadyMs: r(raw.appReadyAt - raw.openedAt),
      firstStageMs: stageMarks.length ? rel(epoch(stageMarks[0].t)) : null,
      stages,
      requests: calls.length,
      networkMs: r(networkMs),
      clientMs: r(clientMs),
      longTaskMs: r(longTaskMs),
      longTaskOffNetworkMs: r(longOff),
      idleOffNetworkMs: r(clientMs - longOff),
      maxConcurrency,
      waves,
      calls,
      sheetCalls,
      afterCalls,
      failed: raw.wire.filter((w) => w.failed || w.status >= 400).length,
    },
  }
}
