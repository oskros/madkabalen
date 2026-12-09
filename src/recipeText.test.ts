import { describe, expect, it } from 'vitest'
import { ahead, displayName, host, minutes, minutesText, prePrepText, prepLabel, startWhen, timeText } from './recipeText'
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
  })

  it('labels a card that needs preparing ahead, and stays quiet otherwise', () => {
    expect(prePrepText(1440)).toBe('Start dagen før')
    expect(prePrepText(60)).toBe('Start 1 time før')
    expect(prePrepText(0)).toBeNull()
    expect(prePrepText(null)).toBeNull()
    expect(prePrepText(undefined)).toBeNull()
  })

  it('names the prep chip by when to start, or Tø op for thawing alone', () => {
    expect(prepLabel(120)).toBe('2 timer før')
    expect(prepLabel(null, true)).toBe('Tø op')
    expect(prepLabel(120, true)).toBe('Natten over')
    expect(prepLabel(1440, true)).toBe('Dagen før')
    expect(prepLabel(null)).toBeNull()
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
