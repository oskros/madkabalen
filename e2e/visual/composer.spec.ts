import { expect, test, type Page } from '@playwright/test'
import { boot, dialog } from './harness'
import { RECIPES, type World } from './world'

type Row = Record<string, unknown>

const needs = (over: Row = {}): Row => ({
  starch_gap: false, staple: null, starch_open: false, veg_gap: true, fresh_gap: false, protein_need: 'ok', protein_g: 22, dinner_protein: 22, needs_side: true, wants_side: false, ...over,
})
const ranked = (id: string, heroes: string[]): Row => ({ id, score: 10, protein_g: 2, heroes, proteins: [], active_minutes: 10, fills: ['groent'], includes: [] })

const side = (id: string, name: string): Row => ({
  id, name, source_url: `https://www.valdemarsro.dk/${id}/`, active_minutes: 10, passive_minutes: null, tags: [], dish_type: [], needs_side: false,
  is_vegetarian: true, is_vegan: true, is_pescetarian: false, main_protein: null, proteins: [], heroes: [id], season_hits: [], rating: null,
  meal_type: 'side', pre_prep_minutes: null, hidden: false, hidden_reason: null, off_season: null, image_url: null, pairing: null,
})
const SIDES = [side('tomatsalat', 'Tomatsalat med rødløg'), side('coleslaw', 'Coleslaw med æble')]

/** The composer ranks two sides nobody has eaten for the salmon; every call is kept to check what the app asked for. */
function withComposer(calls: Row[]) {
  return (w: World) => {
    for (const r of SIDES) if (!RECIPES.some((x) => x.id === r.id)) RECIPES.push(r)
    w.tables.recipes.push(...SIDES)
    w.tables.plan_slots = [
      ...w.tables.plan_slots.filter((s) => s.plan_id !== 'p-uge51'),
      { plan_id: 'p-uge51', date: '2026-12-15', main_id: 'laks-citron', side_id: null, staple_id: null, locked: false },
    ]
    w.rpc.compose_plates = (args: Row) => {
      calls.push(args)
      return (args.p_mains as string[]).map((main_id) => ({ main_id, needs: needs(), sides: [ranked('tomatsalat', ['tomatsalat']), ranked('coleslaw', ['coleslaw'])] }))
    }
    w.rpc.save_plan_dinners = (args: Row, tables: Record<string, Row[]>) => {
      const id = args.p_plan as string
      tables.plan_slots = [...tables.plan_slots.filter((s) => s.plan_id !== id), ...(args.p_slots as Row[]).map((s) => ({ plan_id: id, ...s }))]
      return id
    }
  }
}

const card = (page: Page, date: string) => page.locator(`li.day[data-date="${date}"]`)

test.use({ viewport: { width: 412, height: 915 } })

test('+ Tilbehør takes the composer\'s best side, and Byt walks down its ranking', async ({ page }) => {
  const calls: Row[] = []
  const { unknown, errors, settled } = await boot(page, { tweak: withComposer(calls), hash: '#madplan/p-uge51' }, false)
  const evening = card(page, '2026-12-15')
  await evening.getByRole('button', { name: 'Tilbehør', exact: true }).click()
  await expect(evening.locator('.side')).toContainText('Tomatsalat med rødløg')
  expect(calls.at(-1)).toMatchObject({ p_mains: ['laks-citron'], p_diets: [''], p_month: 12, p_limit: 20 })

  await evening.locator('.side').click()
  await dialog(page).getByRole('button', { name: 'Byt tilbehør' }).click()
  await expect(evening.locator('.side')).toContainText('Coleslaw med æble')
  expect(calls.at(-1)!.p_seed).not.toBe(calls.at(-2)!.p_seed)
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
