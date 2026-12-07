import { describe, expect, it } from 'vitest'
import { listUndo, settingUndo } from './chatUndo'

const item = (id: string, checked = false, cleared = false) => ({ id, checked_at: checked ? 't' : null, cleared_at: cleared ? 't' : null })
const now = '2026-12-07T18:00:00Z'

describe('listUndo', () => {
  it('undoes an add by deleting the items still on the list', () => {
    expect(listUndo({ op: 'add', ids: ['a', 'b'] }, [item('a'), item('b', true), item('x')], now)).toEqual({ state: { kind: 'undo' }, ops: [{ id: 'a', patch: null }, { id: 'b', patch: null }] })
    expect(listUndo({ op: 'add', ids: ['a'] }, [item('a', false, true)], now).state).toEqual({ kind: 'undone' })
  })
  it('undoes a remove by bringing cleared items back', () => {
    expect(listUndo({ op: 'remove', ids: ['a', 'b'] }, [item('a', false, true)], now)).toEqual({
      state: { kind: 'undo' }, ops: [{ id: 'a', patch: { cleared_at: null } }, { id: 'b', patch: { cleared_at: null } }],
    })
    expect(listUndo({ op: 'remove', ids: ['a'] }, [item('a')], now).state).toEqual({ kind: 'undone' })
  })
  it('undoes checks and unchecks only on items still in that state', () => {
    expect(listUndo({ op: 'check', ids: ['a', 'b'] }, [item('a', true), item('b')], now)).toEqual({ state: { kind: 'undo' }, ops: [{ id: 'a', patch: { checked_at: null, checked_by: null } }] })
    expect(listUndo({ op: 'check', ids: ['a'] }, [item('a')], now).state).toEqual({ kind: 'undone' })
    expect(listUndo({ op: 'uncheck', ids: ['a'] }, [item('a')], now).ops).toEqual([{ id: 'a', patch: { checked_at: now } }])
    expect(listUndo({ op: 'check', ids: ['a'] }, [], now).state).toEqual({ kind: 'changed' })
  })
})

describe('settingUndo', () => {
  it('offers undo while the value is what Claude set', () => {
    expect(settingUndo({ field: 'dinner_time', from: '18:00', to: '18:30' }, { dinner_time: '18:30' })).toEqual({ kind: 'undo' })
    expect(settingUndo({ field: 'dinner_time', from: '18:00', to: '18:30' }, { dinner_time: '18:00' })).toEqual({ kind: 'undone' })
    expect(settingUndo({ field: 'dinner_time', from: '18:00', to: '18:30' }, { dinner_time: '19:00' })).toEqual({ kind: 'changed' })
  })
  it('compares lists regardless of order', () => {
    expect(settingUndo({ field: 'avoid', from: ['fisk'], to: ['fisk', 'svampe'] }, { avoid: ['svampe', 'fisk'] })).toEqual({ kind: 'undo' })
  })
})
