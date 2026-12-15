import { expect, it } from 'vitest'
import snapshot from '../supabase/sql-limits.json'
import { CANDIDATE_LIMITS, SOURCE_COUNT_POWER, SOURCE_FACTORS, WORD_MAX, WORD_MIN } from '../supabase/functions/_shared/planning'
import { BROWSE_MAX } from '../supabase/functions/chat/logic'
import { OWN_LIMITS } from './ownRecipe'

it('the app limits match the database snapshot that check-app-limits.py writes', () => {
  expect({ ...CANDIDATE_LIMITS, WORD_MIN, WORD_MAX, BROWSE_MAX, SOURCE_LESS: SOURCE_FACTORS.mindre, SOURCE_MORE: SOURCE_FACTORS.mere, SOURCE_COUNT_POWER, ...OWN_LIMITS }).toEqual(snapshot)
})
