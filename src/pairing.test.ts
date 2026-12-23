import { describe, expect, it } from 'vitest'
import { covers, gaps } from '../supabase/functions/_shared/pairing'
import type { Pairing, PairingLevel } from './types'

type Has = [PairingLevel, PairingLevel, PairingLevel, PairingLevel]

/** Tags as `stivelse groent protein friskhed`, the order the pairing run reports them in. */
const tags = (role: Pairing['role'], [stivelse, groent, protein, friskhed]: Has, tyngde: Pairing['tyngde'], cuisine: string, over: Partial<Pairing> = {}): Pairing =>
  ({ role, role_confidence: 'sure', stivelse, groent, protein, friskhed, tyngde, cuisine, needs_condiment: false, ...over })

describe('gaps', () => {
  it('counts stivelse, groent and protein only at none', () => {
    expect(gaps(tags('main', ['none', 'some', 'none', 'none'], 'light', 'nordisk'))).toEqual(['stivelse', 'protein'])
    expect(gaps(tags('main', ['some', 'some', 'some', 'none'], 'light', 'nordisk'))).toEqual([])
  })

  it('wants something fresh only on a heavy main without full friskhed', () => {
    expect(gaps(tags('main', ['full', 'full', 'full', 'some'], 'heavy', 'nordisk'))).toEqual(['friskhed'])
    expect(gaps(tags('main', ['full', 'full', 'full', 'none'], 'heavy', 'nordisk'))).toEqual(['friskhed'])
    expect(gaps(tags('main', ['full', 'full', 'full', 'full'], 'heavy', 'nordisk'))).toEqual([])
    expect(gaps(tags('main', ['full', 'full', 'full', 'none'], 'light', 'nordisk'))).toEqual([])
  })

  it('lets a side cover a dimension only at full', () => {
    expect(covers(tags('side', ['full', 'some', 'none', 'full'], 'light', 'neutral'))).toEqual(['stivelse', 'friskhed'])
  })
})
