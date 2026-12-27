import { budgetFrom, type Budget } from '../chat/context.ts'
import type { Client, UserDb } from '../chat/handler.ts'
import { BASE_KEYWORDS, householdKeywords, keywords, TRANSCRIBE_CONTEXT } from '../_shared/voiceHints.ts'

export const LISTEN_PROTOCOL = 'madplan-listen'
export const LIVE_MODEL = 'gpt-live-transcribe'
export const LIVE_URL = 'wss://api.openai.com/v1/realtime?intent=transcription'
export const LIVE_MAX_SECONDS = 35
/** OpenAI charges $0.017 per minute of live audio. */
export const LIVE_MICRO_USD_PER_MINUTE = 17_000
/** Mono PCM16 at 24 kHz. */
export const PCM_BYTES_PER_SECOND = 48_000
export const COMMIT_MIN_BYTES = PCM_BYTES_PER_SECOND / 10
export const FINISH_TIMEOUT_MS = 3_000
export const OPEN_TIMEOUT_MS = 5_000

type Message = { data: unknown }
export type Sock = {
  send(data: string): void
  close(code?: number, reason?: string): void
  onopen: (() => void) | null
  onmessage: ((e: Message) => void) | null
  onclose: (() => void) | null
  onerror: (() => void) | null
}

export type ListenDeps = {
  clients(auth: string): { userDb: UserDb; adminDb: Client }
  openaiKey: string | undefined
  upstream(key: string): Sock
  logError(what: string, e: unknown): void
  setTimer(fn: () => void, ms: number): unknown
  clearTimer(id: unknown): void
}

export const liveCost = (seconds: number) => Math.ceil(seconds * LIVE_MICRO_USD_PER_MINUTE / 60)

export function jwtFrom(protocols: string[]): string | null {
  const jwt = protocols.find((p) => p.startsWith('jwt-'))?.slice(4)
  return jwt && /^[A-Za-z0-9_.-]+$/.test(jwt) ? jwt : null
}

export function base64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export const sessionUpdate = (words: string[]) => ({
  type: 'session.update',
  session: {
    type: 'transcription',
    audio: {
      input: {
        format: { type: 'audio/pcm', rate: 24_000 },
        noise_reduction: { type: 'near_field' },
        transcription: { model: LIVE_MODEL, languages: ['da'], prompt: TRANSCRIBE_CONTEXT, keywords: words, delay: 'low' },
        turn_detection: null,
      },
    },
  },
})

const codeOf = (e: unknown) => {
  const x = (e && typeof e === 'object' ? e : {}) as { code?: unknown; status?: unknown; name?: unknown }
  return { code: x.code ?? x.status ?? x.name }
}

function bytesOf(data: unknown): Uint8Array | null {
  if (data instanceof ArrayBuffer) return new Uint8Array(data)
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  return null
}

type Admitted = { userId: string; household: string; userDb: UserDb; adminDb: Client }

class Session {
  private bytes = 0
  private sinceCommit = 0
  private cap = LIVE_MAX_SECONDS * PCM_BYTES_PER_SECOND
  private queue: string[] = []
  private ready = false
  private upstream: Sock | null = null
  private awaiting = 0
  private usageSeconds = 0
  private finishing = false
  private ended = false
  private admitted: Admitted | null = null
  private timers: unknown[] = []
  private starting: Promise<void> = Promise.resolve()
  private resolve!: () => void
  readonly done = new Promise<void>((r) => (this.resolve = r))

  constructor(private client: Sock, private jwt: string | null, private deps: ListenDeps) {
    client.onmessage = (e) => this.fromClient(e.data)
    client.onclose = () => void this.end()
    client.onerror = () => void this.end()
  }

  run() {
    this.starting = this.start().catch((e) => {
      this.deps.logError('listen failed', codeOf(e))
      this.toClient({ type: 'error' })
      void this.end()
    })
    return this.done
  }

  private toClient(event: Record<string, unknown>) {
    try {
      this.client.send(JSON.stringify(event))
    } catch {}
  }

  private toUpstream(event: Record<string, unknown>) {
    const text = JSON.stringify(event)
    if (this.ready && this.upstream) this.upstream.send(text)
    else this.queue.push(text)
  }

  private refuse(status: number, error: string, budget: Budget | null = null) {
    this.toClient({ type: 'refused', status, error, budget })
    void this.end()
  }

  private async start() {
    const { deps } = this
    if (!this.jwt) return this.refuse(401, 'Log ind igen.')
    const { userDb, adminDb } = deps.clients(`Bearer ${this.jwt}`)
    const { data: userData, error: userError } = await userDb.auth.getUser()
    if (userError || !userData?.user) return this.refuse(401, 'Log ind igen.')
    const { data: household, error: householdError } = await userDb.rpc('my_household')
    if (householdError) return this.refuse(401, 'Log ind igen.')
    if (!household) return this.refuse(403, 'Du er ikke med i en familie.')
    const key = deps.openaiKey
    if (!key) return this.refuse(503, 'Tale er ikke slået til.')
    if (this.ended) return

    const { data: started, error: startError } = await adminDb.rpc('begin_llm_request', { p_user: userData.user.id, p_household: household })
    if (startError) throw startError
    if (started === 0) this.admitted = { userId: userData.user.id, household: household as string, userDb, adminDb }
    if (started === -1) return this.refuse(403, 'Sous er ikke slået til for jeres familie.')
    if (started === -2 || started === -3) return this.refuse(429, 'Sous har fri resten af dagen.', await this.budget(userDb))
    if (started === -4) return this.refuse(409, 'Sous svarer allerede.')
    if (started !== 0) return this.refuse(500, 'Det gik galt. Prøv igen.')
    if (this.ended) return

    const budget = await this.budget(userDb)
    if (budget) {
      const seconds = Math.floor((budget.budget - budget.spent) * 60 / LIVE_MICRO_USD_PER_MINUTE)
      this.cap = Math.max(1, Math.min(LIVE_MAX_SECONDS, seconds)) * PCM_BYTES_PER_SECOND
      if (this.bytes >= this.cap) this.reachCap()
    }
    const words = householdKeywords(userDb).catch((e) => {
      deps.logError('voice hints not read', codeOf(e))
      return [] as string[]
    })
    if (this.ended) return

    const up = deps.upstream(key)
    this.upstream = up
    this.timers.push(deps.setTimer(() => {
      if (this.ready || this.ended) return
      deps.logError('live transcription did not open', {})
      this.toClient({ type: 'error' })
      void this.end()
    }, OPEN_TIMEOUT_MS))
    up.onopen = () => {
      void words.then((own) => {
        if (this.ended) return
        up.send(JSON.stringify(sessionUpdate(keywords(BASE_KEYWORDS, own))))
        for (const text of this.queue) up.send(text)
        this.queue = []
        this.ready = true
        this.toClient({ type: 'ready' })
        this.checkDone()
      })
    }
    up.onmessage = (e) => this.fromUpstream(e.data)
    up.onclose = () => this.upstreamGone()
    up.onerror = () => this.upstreamGone()
  }

  private async budget(userDb: UserDb): Promise<Budget | null> {
    try {
      const { data } = await userDb.rpc('my_llm_budget')
      return budgetFrom(Array.isArray(data) ? data[0] : null)
    } catch {
      return null
    }
  }

  private upstreamGone() {
    if (this.ended) return
    this.deps.logError('live transcription closed', {})
    if (!this.finishing) this.toClient({ type: 'error' })
    void this.end()
  }

  private fromClient(data: unknown) {
    if (this.ended) return
    const audio = bytesOf(data)
    if (audio) return this.append(audio)
    if (typeof data !== 'string' || data.length > 100) return
    let type: unknown
    try {
      type = (JSON.parse(data) as { type?: unknown }).type
    } catch {
      return
    }
    if (type === 'commit') this.commit()
    if (type === 'finish') this.finish()
    if (type === 'cancel') void this.end()
  }

  private append(audio: Uint8Array) {
    if (this.finishing) return
    const room = this.cap - this.bytes
    if (room <= 0) return
    const take = Math.min(audio.byteLength, room) & ~1
    if (!take) return
    this.bytes += take
    this.sinceCommit += take
    this.toUpstream({ type: 'input_audio_buffer.append', audio: base64(audio.subarray(0, take)) })
    if (this.bytes >= this.cap) this.reachCap()
  }

  private reachCap() {
    this.toClient({ type: 'cap' })
    this.finish()
  }

  private commit() {
    if (this.sinceCommit < COMMIT_MIN_BYTES) return
    this.toUpstream({ type: 'input_audio_buffer.commit' })
    this.sinceCommit = 0
    this.awaiting++
  }

  private finish() {
    if (this.finishing) return
    this.finishing = true
    this.commit()
    this.timers.push(this.deps.setTimer(() => void this.end(), FINISH_TIMEOUT_MS))
    this.checkDone()
  }

  private checkDone() {
    if (this.finishing && this.ready && this.awaiting <= 0) void this.end()
  }

  private fromUpstream(data: unknown) {
    if (this.ended || typeof data !== 'string') return
    let e: Record<string, unknown>
    try {
      e = JSON.parse(data)
    } catch {
      return
    }
    const item = typeof e.item_id === 'string' ? e.item_id : null
    switch (e.type) {
      case 'input_audio_buffer.committed':
        if (item) this.toClient({ type: 'committed', item, previous: typeof e.previous_item_id === 'string' ? e.previous_item_id : null })
        return
      case 'conversation.item.input_audio_transcription.delta':
        if (item && typeof e.delta === 'string') this.toClient({ type: 'delta', item, text: e.delta })
        return
      case 'conversation.item.input_audio_transcription.completed': {
        const usage = e.usage as { type?: unknown; seconds?: unknown } | undefined
        if (usage?.type === 'duration' && typeof usage.seconds === 'number' && usage.seconds > 0) this.usageSeconds += usage.seconds
        if (item) this.toClient({ type: 'final', item, text: typeof e.transcript === 'string' ? e.transcript : '' })
        this.awaiting--
        return this.checkDone()
      }
      case 'conversation.item.input_audio_transcription.failed':
        this.deps.logError('live transcription failed', codeOf(e.error))
        if (item) this.toClient({ type: 'failed', item })
        this.awaiting--
        return this.checkDone()
      case 'error': {
        const code = codeOf(e.error)
        this.deps.logError('live transcription error', code)
        if (code.code === 'input_audio_buffer_commit_empty') {
          this.awaiting--
          this.checkDone()
        }
        return
      }
    }
  }

  private async end() {
    if (this.ended) return
    this.ended = true
    for (const id of this.timers) this.deps.clearTimer(id)
    try {
      this.upstream?.close()
    } catch {}
    await this.starting
    const a = this.admitted
    let budget: Budget | null = null
    if (a) {
      const seconds = Math.ceil(Math.max(this.bytes / PCM_BYTES_PER_SECOND, this.usageSeconds))
      if (seconds > 0) {
        try {
          const { error } = await a.adminDb.rpc('record_llm_usage', {
            p_user: a.userId, p_household: a.household, p_input: 0, p_output: 0, p_cache_read: 0, p_cache_write: 0,
            p_cost: liveCost(seconds), p_voice_seconds: seconds,
          })
          if (error) this.deps.logError('usage not recorded', error)
        } catch (e) {
          this.deps.logError('usage not recorded', e)
        }
      }
      try {
        const { error } = await a.adminDb.rpc('end_llm_request', { p_user: a.userId })
        if (error) this.deps.logError('request not ended', error)
      } catch (e) {
        this.deps.logError('request not ended', e)
      }
      budget = await this.budget(a.userDb)
    }
    this.toClient({ type: 'done', budget })
    try {
      this.client.close(1000)
    } catch {}
    this.resolve()
  }
}

/** Relays one dictation from the app to OpenAI's live transcription and back; resolves once usage is recorded and the Sous request has ended. */
export function listen(client: Sock, jwt: string | null, deps: ListenDeps): Promise<void> {
  return new Session(client, jwt, deps).run()
}
