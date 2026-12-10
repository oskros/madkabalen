import { describe, expect, it } from 'vitest'
import { pushMessage } from './pushMessage'

describe('pushMessage', () => {
  it('reads a reminder', () => {
    expect(pushMessage('{"title":"Bedøm aftensmaden","body":"Lasagne","url":"#madplan/2026-12-09","tag":"rating-2026-12-09"}')).toEqual({
      title: 'Bedøm aftensmaden',
      body: 'Lasagne',
      url: '#madplan/2026-12-09',
      tag: 'rating-2026-12-09',
    })
  })

  it('only opens the app’s own pages', () => {
    expect(pushMessage('{"title":"x","url":"https://evil.example"}').url).toBe('#madplan')
    expect(pushMessage('{"title":"x","url":"#lister/5b6d6d6e-9e6f"}').url).toBe('#lister/5b6d6d6e-9e6f')
  })

  it('falls back on anything unreadable', () => {
    expect(pushMessage('nope')).toEqual({ title: 'Madkabalen', url: '#madplan' })
    expect(pushMessage(undefined)).toEqual({ title: 'Madkabalen', url: '#madplan' })
  })
})
