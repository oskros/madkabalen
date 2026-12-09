import { describe, expect, it } from 'vitest'
import { familySummary, madplanSummary, remindersSummary, settingSection } from './settingsSummary'

describe('settings summaries', () => {
  it('counts the people and the members', () => {
    expect(familySummary(2, [6, 9], 2)).toBe('2 voksne, 2 børn · 2 medlemmer')
    expect(familySummary(1, [], 1)).toBe('1 voksen · 1 medlem')
    expect(familySummary(2, [4], null)).toBe('2 voksne, 1 barn')
  })

  it('names the diet, the allergies and the dinner time', () => {
    expect(madplanSummary([], ['milk', 'nuts'], '18:00:00')).toBe('Alt · 2 allergier · kl. 18.00')
    expect(madplanSummary(['fish', 'shellfish', 'red_meat', 'poultry', 'pork'], [], '17:30:00')).toBe('Vegetar · kl. 17.30')
    expect(madplanSummary(['pork'], ['gluten'], '18:30')).toBe('Egen kost · 1 allergi · kl. 18.30')
  })

  it('says whether reminders reach this device', () => {
    expect(remindersSummary('on')).toBe('Til')
    expect(remindersSummary('blocked')).toBe('Blokeret i browseren')
    expect(remindersSummary(null)).toBe('')
  })

  it('opens the section a setting Sous changed lives in', () => {
    expect(settingSection('child_ages')).toBe('familie')
    expect(settingSection('dinner_time')).toBe('madplan')
    expect(settingSection('allergies')).toBe('madplan')
  })
})
