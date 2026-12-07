import { fromDayNo } from './dates'
import { describe, expect, it } from 'vitest'
import { undoState } from './chatUndo'
import type { Recipe, Slot } from './types'

const r = (id: string) => ({ id, name: id }) as Recipe
const slot = (day: number, main: string | null, side: string | null = null): Slot => ({ day, date: fromDayNo(day), main: main ? r(main) : null, side: side ? r(side) : null, locked: false })

describe('undoState', () => {
  const change = { day: 2, part: 'main' as const, recipe_id: 'new', from_id: 'old' }

  it('offers undo while the dish Claude chose is still there', () => {
    expect(undoState(change, [slot(1, 'a'), slot(2, 'new'), slot(3, 'c')])).toEqual({ kind: 'undo', day: 2 })
  })
  it('follows the dish when the family moved it to another day', () => {
    expect(undoState(change, [slot(1, 'new'), slot(2, 'a'), slot(3, 'c')])).toEqual({ kind: 'undo', day: 1 })
  })
  it('shows undone once the old dish is back', () => {
    expect(undoState(change, [slot(1, 'a'), slot(2, 'old'), slot(3, 'c')])).toEqual({ kind: 'undone' })
  })
  it('shows changed when the slot holds something else', () => {
    expect(undoState(change, [slot(1, 'a'), slot(2, 'other'), slot(3, 'c')])).toEqual({ kind: 'changed' })
  })
  it('shows changed rather than duplicating a dish that is already elsewhere', () => {
    expect(undoState(change, [slot(1, 'old'), slot(2, 'new')])).toEqual({ kind: 'changed' })
  })
  it('has no undo for old messages without from_id or an empty day', () => {
    expect(undoState({ day: 2, part: 'main', recipe_id: 'new' }, [slot(2, 'new')])).toEqual({ kind: 'kept', day: 2 })
    expect(undoState({ ...change, from_id: null }, [slot(2, 'new')])).toEqual({ kind: 'kept', day: 2 })
  })
  it('matches sides only against sides', () => {
    const side = { day: 1, date: fromDayNo(1), part: 'side' as const, recipe_id: 's2', from_id: 's1' }
    expect(undoState(side, [slot(1, 'a', 's2')])).toEqual({ kind: 'undo', day: 1 })
    expect(undoState(side, [slot(1, 'a', 's1')])).toEqual({ kind: 'undone' })
    expect(undoState(side, [slot(1, 's2', null)])).toEqual({ kind: 'changed' })
  })
})
