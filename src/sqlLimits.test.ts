import { expect, it } from 'vitest'
import snapshot from '../supabase/sql-limits.json'
import { CANDIDATE_LIMITS, WORD_MAX, WORD_MIN } from '../supabase/functions/_shared/planning'
import { BROWSE_MAX } from '../supabase/functions/chat/logic'

it('the app limits match the database snapshot that check-app-limits.py writes', () => {
  expect({ ...CANDIDATE_LIMITS, WORD_MIN, WORD_MAX, BROWSE_MAX }).toEqual(snapshot)
})
