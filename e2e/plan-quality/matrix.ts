import type { PlanSettings } from '../../src/types'
import { addDays } from '../../src/dates'

export type Case = { id: string; group: string; settings: PlanSettings; run?: number }

export const FIRST_DATE = process.env.PLAN_QUALITY_START ?? '2026-12-14'

/** `maxMinutes` is the same limit on every evening. */
const base = (days: number, { maxMinutes = null, ...over }: Partial<PlanSettings> & { maxMinutes?: number | null } = {}): PlanSettings => ({
  days, limits: maxMinutes ? Object.fromEntries(Array.from({ length: days }, (_, i) => [addDays(FIRST_DATE, i), maxMinutes])) : {},
  vegDays: 0, veganDays: 0, pescDays: 0, avoid: [], include: [], sides: 'needed', ...over,
})

type Diet = { name: string; diet: (days: number) => Partial<PlanSettings> }
const DIETS: Diet[] = [
  { name: 'omni', diet: () => ({}) },
  { name: 'veg1', diet: () => ({ vegDays: 1 }) },
  { name: 'veg2', diet: () => ({ vegDays: 2 }) },
  { name: 'vegall', diet: (d) => ({ vegDays: d }) },
  { name: 'vegan1veg1', diet: () => ({ vegDays: 1, veganDays: 1 }) },
  { name: 'pesc2', diet: () => ({ pescDays: 2 }) },
  { name: 'pescall', diet: (d) => ({ pescDays: d }) },
]
const TIMES = [null, 30, 45] as const
const minutesTag = (m: number | null) => (m ? `${m}m` : 'free')

/** The settings families plausibly use, each case one fresh plan; repeats share settings to measure variety. */
export function cases(): Case[] {
  const out: Case[] = []
  const add = (group: string, name: string, settings: PlanSettings, run?: number) =>
    out.push({ id: `${String(out.length + 1).padStart(3, '0')}-${group}-${name}${run ? `-r${run}` : ''}`, group, settings, run })

  for (const days of [3, 5, 7])
    for (const d of DIETS)
      for (const m of TIMES) add('grid', `${days}d-${d.name}-${minutesTag(m)}`, base(days, { ...d.diet(days), maxMinutes: m }))

  for (const days of [5, 7])
    for (const d of [DIETS[0], DIETS[2], DIETS[4]])
      for (const m of [null, 30]) add('sides', `${days}d-${d.name}-${minutesTag(m)}`, base(days, { ...d.diet(days), maxMinutes: m, sides: 'always' }))

  for (const avoid of ['svampe', 'fisk', 'kylling'])
    for (const days of [5, 7])
      for (const d of [DIETS[0], DIETS[1]]) add('avoid', `${avoid}-${days}d-${d.name}`, base(days, { ...d.diet(days), avoid: [avoid] }))

  for (const include of [['grønkål'], ['rødbede'], ['laks', 'porre']])
    for (const days of [5, 7])
      for (const d of [DIETS[0], DIETS[2]]) add('include', `${include.join('+')}-${days}d-${d.name}`, base(days, { ...d.diet(days), include }))

  for (const days of [3, 5, 7])
    for (const m of [null, 30]) add('vegan', `${days}d-veganall-${minutesTag(m)}`, base(days, { veganDays: days, maxMinutes: m }))

  const FAMILY: [string, PlanSettings][] = [
    ['5d-veg1-30m-svampe-grønkål', base(5, { vegDays: 1, maxMinutes: 30, avoid: ['svampe'], include: ['grønkål'] })],
    ['7d-veg2-pesc1-45m-always', base(7, { vegDays: 2, pescDays: 1, maxMinutes: 45, sides: 'always' })],
    ['7d-veg1-vegan1-pesc1-free', base(7, { vegDays: 1, veganDays: 1, pescDays: 1 })],
    ['5d-pesc1-30m-kylling', base(5, { pescDays: 1, maxMinutes: 30, avoid: ['kylling'] })],
    ['3d-veg1-45m-rødbede', base(3, { vegDays: 1, maxMinutes: 45, include: ['rødbede'] })],
    ['7d-omni-30m-svampe-fisk', base(7, { maxMinutes: 30, avoid: ['svampe', 'fisk'] })],
    ['5d-veg2-free-always-porre', base(5, { vegDays: 2, sides: 'always', include: ['porre'] })],
    ['7d-vegall-30m-svampe', base(7, { vegDays: 7, maxMinutes: 30, avoid: ['svampe'] })],
    ['5d-omni-45m-laks', base(5, { maxMinutes: 45, include: ['laks'] })],
    ['7d-pesc2-free-kylling-always', base(7, { pescDays: 2, avoid: ['kylling'], sides: 'always' })],
    ['5d-vegan2-30m', base(5, { veganDays: 2, maxMinutes: 30 })],
    ['3d-omni-30m-always', base(3, { maxMinutes: 30, sides: 'always' })],
  ]
  for (const [name, s] of FAMILY) add('family', name, s)

  const REPEATS: [string, PlanSettings][] = [
    ['5d-omni-free', base(5)],
    ['7d-veg2-45m', base(7, { vegDays: 2, maxMinutes: 45 })],
    ['5d-omni-30m', base(5, { maxMinutes: 30 })],
    ['7d-vegall-free', base(7, { vegDays: 7 })],
    ['5d-pesc1-veg1-free-always', base(5, { pescDays: 1, vegDays: 1, sides: 'always' })],
  ]
  for (const [name, s] of REPEATS) for (let run = 1; run <= 6; run++) add('repeat', name, s, run)
  return out
}
