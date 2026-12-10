import { describe, expect, it } from 'vitest'
import { latestWriter } from './latestWriter'

const deferred = () => {
  let resolve!: () => void
  let reject!: (e: Error) => void
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('latestWriter', () => {
  it('writes one at a time and ends on the newest value, as rapid Flyt op taps do', async () => {
    const calls: { value: number; done: ReturnType<typeof deferred> }[] = []
    const write = latestWriter<number>((value) => {
      const done = deferred()
      calls.push({ value, done })
      return done.promise
    })
    const results = [write(1), write(2), write(3), write(4)]
    expect(calls.map((c) => c.value)).toEqual([1])
    calls[0].done.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(calls.map((c) => c.value)).toEqual([1, 4])
    calls[1].done.resolve()
    expect(await Promise.all(results)).toEqual([false, false, false, true])
  })

  it('a value sent after the last write finished is written again', async () => {
    const seen: number[] = []
    const write = latestWriter<number>(async (v) => { seen.push(v) })
    expect(await write(1)).toBe(true)
    expect(await write(2)).toBe(true)
    expect(seen).toEqual([1, 2])
  })

  it('a failed write rejects every waiting value and drops the queued one', async () => {
    const seen: number[] = []
    const write = latestWriter<number>(async (v) => {
      seen.push(v)
      if (v === 1) throw new Error('offline')
    })
    const a = write(1)
    const b = write(2)
    await expect(a).rejects.toThrow('offline')
    await expect(b).rejects.toThrow('offline')
    expect(seen).toEqual([1])
    expect(await write(3)).toBe(true)
    expect(seen).toEqual([1, 3])
  })
})
