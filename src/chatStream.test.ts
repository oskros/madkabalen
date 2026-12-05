import { describe, expect, it } from 'vitest'
import { splitEvents } from './chatStream'

describe('splitEvents', () => {
  it('parses whole lines and keeps the partial tail', () => {
    const { events, rest } = splitEvents('{"type":"status","text":"Tænker…"}\n{"type":"done","reply":"ok","chan')
    expect(events).toEqual([{ type: 'status', text: 'Tænker…' }])
    expect(rest).toBe('{"type":"done","reply":"ok","chan')
  })
  it('skips blank and broken lines', () => {
    const { events, rest } = splitEvents('\nnot json\n{"type":"error","error":"Nej"}\n')
    expect(events).toEqual([{ type: 'error', error: 'Nej' }])
    expect(rest).toBe('')
  })
})
