import { describe, expect, it } from 'vitest'
import { ahead, cardTime, displayName, host, leadOf, minutes, minutesText, prePrepText, startWhen, timeText } from './recipeText'
import type { Recipe } from './types'

describe('recipe text', () => {
  it('drops the serving count from a recipe name', () => {
    expect(displayName('Lasagne (4 pers.)')).toBe('Lasagne')
    expect(displayName('Suppe (2-4 pers)')).toBe('Suppe')
    expect(displayName('Pers. pasta')).toBe('Pers. pasta')
  })

  it('shows a source by its host, without www and only for web links', () => {
    expect(host('https://www.valdemarsro.dk/lasagne/')).toBe('valdemarsro.dk')
    expect(host('javascript:alert(1)')).toBeNull()
    expect(host(null)).toBeNull()
  })

  it('says how far ahead to start', () => {
    expect(ahead(30)).toBe('30 min før')
    expect(ahead(90)).toBe('1,5 timer før')
    expect(ahead(60)).toBe('1 time før')
    expect(ahead(720)).toBe('Natten over')
    expect(ahead(1440)).toBe('Dagen før')
    expect(ahead(2880)).toBe('2 dage før')
    expect(startWhen(720)).toBe('natten over')
    expect(ahead(479)).toBe('8 timer før')
    expect(ahead(480)).toBe('Natten over')
    expect(ahead(600)).toBe('Natten over')
    expect(ahead(480, 30, true)).toBe('Dagen før')
  })

  it('counts the cooking into a lead under 8 hours, and names longer ones by the day', () => {
    expect(ahead(60, 40)).toBe('2 timer før')
    expect(ahead(180, 75, true)).toBe('4,5 timer før')
    expect(ahead(720, 75)).toBe('Natten over')
    expect(ahead(720, 160, true)).toBe('Dagen før')
    expect(ahead(1080, 30)).toBe('Natten over')
    expect(ahead(2880, 45, true)).toBe('2 dage før')
  })

  it('labels a card that needs starting ahead, and stays quiet otherwise', () => {
    expect(prePrepText(leadOf({ pre_prep_minutes: 1440, cook: 30 }))).toBe('Start dagen før')
    expect(prePrepText(leadOf({ pre_prep_minutes: 60, cook: 40 }))).toBe('Start 2 timer før')
    expect(prePrepText(leadOf({ post_prep_minutes: 180, cook: 75 }))).toBe('Start 4,5 timer før')
    expect(prePrepText(leadOf({ pre_prep_minutes: 0, cook: 30 }))).toBeNull()
    expect(prePrepText(leadOf({ pre_prep_minutes: null, post_prep_minutes: null, cook: 30 }))).toBeNull()
    expect(leadOf({ pre_prep_minutes: 60, post_prep_minutes: 720, cook: 30 })).toEqual({ wait: 780, cook: 30, made: true })
  })

  it('counts passive time into the total', () => {
    const r = { active_minutes: 20, passive_minutes: 40 } as Recipe
    expect(timeText(r)).toBe('20 min arbejdstid, 60 min i alt')
    expect(timeText({ ...r, passive_minutes: null })).toBe('20 min arbejdstid')
    expect(timeText({ ...r, active_minutes: 0 })).toBeNull()
  })

  it('shows total time on cards', () => {
    expect(minutes({ active_minutes: 20, passive_minutes: 42 })).toBe('65 min')
    expect(minutes({ active_minutes: 20, passive_minutes: null })).toBe('20 min')
    expect(minutes({ active_minutes: 0, passive_minutes: 40 })).toBeNull()
    expect(minutes({ active_minutes: 20, passive_minutes: 2160 })).toBe('20 min, skal trække')
    expect(minutes({ active_minutes: 20, passive_minutes: 715 })).toBe('735 min')
    expect(cardTime(undefined, 2180)).toBe('2180 min')
    expect(cardTime(20, 2180)).toBe('20 min, skal trække')
  })
})

describe('minutesText', () => {
  it('rounds up to whole 5 minutes', () => {
    expect(minutesText(42)).toBe('45 min')
    expect(minutesText(30)).toBe('30 min')
    expect(minutesText(31)).toBe('35 min')
    expect(minutesText(null)).toBeNull()
  })
})
