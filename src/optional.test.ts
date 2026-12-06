import { describe, expect, it } from 'vitest'
import { isOptionalLine } from './optional'

describe('isOptionalLine', () => {
  it.each([
    'evt. persille',
    'Evt. blandet grøn salat',
    'evt persille',
    'Eventuelt brød',
    '2 dl evt. bouillon',
    'smør evt.',
    'persille (evt.)',
    '1 skive rodfrugter Eventuelt',
    '1 tsk chili (kan udelades)',
    '1 håndfuld rød skovsyre (kan undlades)',
    'frisk koriander, valgfri',
    'EVT. KETCHUP',
  ])('%s is optional', (raw) => {
    expect(isOptionalLine(raw)).toBe(true)
  })

  it.each([
    'salt og peber efter smag',
    'persille',
    '2 stk. æggeblommer (evt. pasteuriserede)',
    '200 g solbær (evt. fra frost)',
    'Letmælk (eventuelt laktosefri)',
    '2 stk sprød salat evt. hjerte- el. romanisalat',
    'olivenolie (evt. på spray)',
    'eventyrsalat',
    'udeladt fedt',
  ])('%s is needed', (raw) => {
    expect(isOptionalLine(raw)).toBe(false)
  })
})
