import { describe, expect, it } from 'vitest'
import { addDays, copenhagenNow, dateLabel, dayHeading, dayNo, fromDayNo, isoWeekOf, mondayOf, rangeLabel, relativeHeading, shortDate, today } from './dates'

describe('dates', () => {
  it('starts an ISO week on its Monday, also across new year', () => {
    expect(mondayOf('2026-W50')).toBe('2026-12-07')
    expect(mondayOf('2026-W01')).toBe('2025-12-29')
    expect(mondayOf('2026-W53')).toBe('2026-12-28')
  })
  it('gives the ISO week of a date', () => {
    expect(isoWeekOf('2026-12-07')).toBe(50)
    expect(isoWeekOf('2026-12-06')).toBe(49)
    expect(isoWeekOf('2025-12-29')).toBe(1)
    expect(isoWeekOf('2027-01-01')).toBe(53)
  })
  it('adds days across months and leap days', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-29', -1)).toBe('2026-03-28')
  })
  it('turns a date into a day number and back', () => {
    expect(dayNo('2026-12-08') - dayNo('2026-12-07')).toBe(1)
    expect(fromDayNo(dayNo('2026-03-29'))).toBe('2026-03-29')
    expect(fromDayNo(1)).toBe('1970-01-02')
  })
})

describe('Danish date words', () => {
  it('names a dinner by weekday and date', () => {
    expect(dateLabel('2026-12-06')).toBe('søn 6. dec')
    expect(dayHeading('2026-12-06')).toBe('Søn 6.')
    expect(shortDate('2026-12-16')).toBe('ons 16.')
  })
  it('writes a plan as a range, with the month once when it is the same', () => {
    expect(rangeLabel('2026-12-06', '2026-12-12')).toBe('6.-12. dec.')
    expect(rangeLabel('2026-11-28', '2026-12-04')).toBe('28. nov.-4. dec.')
    expect(rangeLabel('2026-05-04', '2026-05-04')).toBe('4. maj')
    expect(rangeLabel('2026-12-28', '2027-01-03')).toBe('28. dec.-3. jan.')
  })
  it('says tonight and tomorrow for the next days', () => {
    expect(relativeHeading('2026-12-07', '2026-12-07')).toBe('I aften')
    expect(relativeHeading('2026-12-08', '2026-12-07')).toBe('I morgen')
    expect(relativeHeading('2026-12-09', '2026-12-07')).toBe('Ons 9.')
  })
})

describe('Copenhagen time', () => {
  it('uses the Copenhagen date, not UTC, around midnight', () => {
    expect(today(new Date('2026-12-07T23:30:00Z'))).toBe('2026-12-08')
    expect(today(new Date('2026-07-07T22:30:00Z'))).toBe('2026-07-08')
    expect(copenhagenNow(new Date('2026-12-07T19:15:00Z'))).toEqual({ date: '2026-12-07', minutes: 20 * 60 + 15 })
  })
})
