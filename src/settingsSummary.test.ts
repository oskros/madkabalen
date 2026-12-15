import { describe, expect, it } from 'vitest'
import { eatsNotText, familySummary, limitsText, madplanSummary, remindersSummary, settingSection } from './settingsSummary'

describe('settings summaries', () => {
  it('counts the people and the members', () => {
    expect(familySummary(2, [6, 9], 2)).toBe('2 voksne, 2 børn · 2 medlemmer')
    expect(familySummary(1, [], 1)).toBe('1 voksen · 1 medlem')
    expect(familySummary(2, [4], null)).toBe('2 voksne, 1 barn')
  })

  it('names the diet, the allergies and the dinner time', () => {
    expect(madplanSummary([], ['milk', 'nuts'], '18:00:00')).toBe('Spiser alt · 2 allergier · kl. 18.00')
    expect(madplanSummary(['fish', 'shellfish', 'red_meat', 'poultry', 'pork'], [], '17:30:00')).toBe('Vegetar · kl. 17.30')
    expect(madplanSummary(['pork'], ['gluten'], '18:30')).toBe('Egen kost · 1 allergi · kl. 18.30')
  })

  it('sums up Spiser ikke as the preset or the groups, then the ingredients', () => {
    expect(eatsNotText([], [])).toBe('Intet')
    expect(eatsNotText(['fish', 'shellfish', 'red_meat', 'poultry', 'pork'], ['koriander'])).toBe('Vegetar, koriander')
    expect(eatsNotText(['pork', 'honey'], ['nødder'])).toBe('Svinekød, honning, nødder (alle slags)')
    expect(eatsNotText([], ['oliven'])).toBe('Oliven')
  })

  it('says whether reminders reach this device', () => {
    expect(remindersSummary('on')).toBe('Slået til')
    expect(remindersSummary('blocked')).toBe('Slået fra i browseren')
    expect(remindersSummary(null)).toBe('')
  })

  it('opens the section a setting Sous changed lives in', () => {
    expect(settingSection('child_ages')).toBe('familie')
    expect(settingSection('dinner_time')).toBe('madplan')
    expect(settingSection('allergies')).toBe('madplan')
  })
})

describe('plan rules', () => {
  // 2026-12-13 is a Sunday.
  const week = ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']

  it('names the limited evenings, in a row as a span', () => {
    expect(limitsText({ '2026-12-15': 30, '2026-12-16': 30 }, week)).toBe('højst 30 min tir.-ons.')
    expect(limitsText({ '2026-12-14': 30, '2026-12-17': 30 }, week)).toBe('højst 30 min man. og tor.')
    expect(limitsText({ '2026-12-13': 45, '2026-12-15': 30, '2026-12-16': 30 }, week)).toBe('højst 30 min tir.-ons., 45 min søn.')
  })

  it('leaves out the days when every evening has the same limit', () => {
    expect(limitsText(Object.fromEntries(week.map((d) => [d, 45])), week)).toBe('højst 45 min')
  })

  it('says nothing without limits, and ignores limits on dates outside the plan', () => {
    expect(limitsText({}, week)).toBeNull()
    expect(limitsText({ '2026-12-01': 30 }, week)).toBeNull()
  })
})
