export type ChatEvent =
  | { type: 'status'; text: string }
  | { type: 'done'; reply: string; changes: unknown[]; budget: unknown }
  | { type: 'error'; error: string; budget?: unknown }

export function splitEvents(buffer: string): { events: ChatEvent[]; rest: string } {
  const lines = buffer.split('\n')
  const rest = lines.pop() ?? ''
  const events: ChatEvent[] = []
  for (const line of lines) {
    if (!line.trim()) continue
    try {
      const e = JSON.parse(line)
      if (e && typeof e.type === 'string') events.push(e as ChatEvent)
    } catch {
      continue
    }
  }
  return { events, rest }
}
