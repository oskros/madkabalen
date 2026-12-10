import { fromDayNo } from './dates'
import { describe, expect, it } from 'vitest'
import { proposalState, undoState } from './chatUndo'
import type { Recipe, Dinner } from './types'

const r = (id: string) => ({ id, name: id }) as Recipe
const dinner = (day: number, main: string | null, side: string | null = null): Dinner => ({ day, date: fromDayNo(day), main: main ? r(main) : null, side: side ? r(side) : null, kept: false })

describe('undoState', () => {
  const change = { part: 'main' as const, recipe_id: 'new', from_id: 'old' }

  it('offers undo while the dish Claude chose is still there', () => {
    expect(undoState(change, [dinner(1, 'a'), dinner(2, 'new'), dinner(3, 'c')])).toEqual({ kind: 'undo', day: 2 })
  })
  it('follows the dish when the family moved it to another day', () => {
    expect(undoState(change, [dinner(1, 'new'), dinner(2, 'a'), dinner(3, 'c')])).toEqual({ kind: 'undo', day: 1 })
  })
  it('shows undone once the old dish is back', () => {
    expect(undoState(change, [dinner(1, 'a'), dinner(2, 'old'), dinner(3, 'c')])).toEqual({ kind: 'undone' })
  })
  it('shows changed when the dinner holds something else', () => {
    expect(undoState(change, [dinner(1, 'a'), dinner(2, 'other'), dinner(3, 'c')])).toEqual({ kind: 'changed' })
  })
  it('shows changed rather than duplicating a dish that is already elsewhere', () => {
    expect(undoState(change, [dinner(1, 'old'), dinner(2, 'new')])).toEqual({ kind: 'changed' })
  })
  it('has no undo for old messages without from_id or an empty day', () => {
    expect(undoState({ part: 'main', recipe_id: 'new' }, [dinner(2, 'new')])).toEqual({ kind: 'kept', day: 2 })
    expect(undoState({ ...change, from_id: null }, [dinner(2, 'new')])).toEqual({ kind: 'kept', day: 2 })
  })
  it('matches sides only against sides', () => {
    const side = { date: fromDayNo(1), part: 'side' as const, recipe_id: 's2', from_id: 's1' }
    expect(undoState(side, [dinner(1, 'a', 's2')])).toEqual({ kind: 'undo', day: 1 })
    expect(undoState(side, [dinner(1, 'a', 's1')])).toEqual({ kind: 'undone' })
    expect(undoState(side, [dinner(1, 's2', null)])).toEqual({ kind: 'changed' })
  })
})

describe('proposalState', () => {
  const today = fromDayNo(2)
  const change = { date: fromDayNo(3), part: 'main' as const, recipe_id: 'new', from_id: 'old' }

  it('asks while the evening is ahead and still holds the dish Sous meant to replace', () => {
    expect(proposalState(change, [dinner(2, 'a'), dinner(3, 'old')], today, false)).toEqual({ kind: 'ask', day: 3 })
  })
  it('turns into an undoable change once Byt put the dish on the plan', () => {
    expect(proposalState(change, [dinner(2, 'a'), dinner(3, 'new')], today, false)).toEqual({ kind: 'undo', day: 3 })
    expect(proposalState(change, [dinner(2, 'a'), dinner(3, 'new')], today, true)).toEqual({ kind: 'undo', day: 3 })
  })
  it('asks again after Fortryd put the old dish back', () => {
    const after = undoState(change, [dinner(3, 'old')])
    expect(after).toEqual({ kind: 'undone' })
    expect(proposalState(change, [dinner(3, 'old')], today, false)).toEqual({ kind: 'ask', day: 3 })
  })
  it('stays declined after Behold', () => {
    expect(proposalState(change, [dinner(3, 'old')], today, true)).toEqual({ kind: 'declined' })
  })
  it('is over once the evening has passed or left the plan', () => {
    expect(proposalState(change, [dinner(3, 'old')], fromDayNo(4), false)).toEqual({ kind: 'over' })
    expect(proposalState(change, [dinner(2, 'a')], today, false)).toEqual({ kind: 'over' })
  })
  it('shows changed when the evening holds another dish than the one Sous saw', () => {
    expect(proposalState(change, [dinner(3, 'other')], today, false)).toEqual({ kind: 'changed' })
  })
  it('asks to fill an empty side', () => {
    const side = { date: fromDayNo(3), part: 'side' as const, recipe_id: 's2', from_id: null }
    expect(proposalState(side, [dinner(3, 'a')], today, false)).toEqual({ kind: 'ask', day: 3 })
    expect(proposalState(side, [dinner(3, 'a', 's1')], today, false)).toEqual({ kind: 'changed' })
  })
})
