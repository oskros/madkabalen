const USER = {
  family_id: null as string | null, family: null as string | null, joined_at: '', last_sign_in_at: null as string | null, last_active_at: null as string | null, onboarded: true,
  ratings: 0, comments: 0, chat_messages: 0, sous_requests: 0, lists: 0, items_added: 0, items_checked: 0, push_devices: 0, plans: 0, dinners: 0,
}
const FAMILY = { id: '', name: '', created_at: '', members: 0, onboarded: 0, plans: 0, saved_plans: 0, trashed_plans: 0, dinners: 0, hidden_recipes: 0 }

export const MOCK_FAMILIES = [
  { ...FAMILY, id: 'f1', name: 'Familien Prøve', created_at: '2026-12-01T10:00:00Z', members: 2, onboarded: 2, plans: 6, saved_plans: 4, trashed_plans: 1, dinners: 34, hidden_recipes: 3 },
  { ...FAMILY, id: 'f2', name: 'Testesen', created_at: '2026-12-05T10:00:00Z', members: 2, onboarded: 1, plans: 2, saved_plans: 1, trashed_plans: 0, dinners: 11, hidden_recipes: 0 },
  { ...FAMILY, id: 'f3', name: 'Hansen-Eksempel og børn', created_at: '2026-12-11T10:00:00Z', members: 1, onboarded: 1, plans: 1, saved_plans: 0, trashed_plans: 0, dinners: 5, hidden_recipes: 1 },
  { ...FAMILY, id: 'f4', name: 'Demo', created_at: '2026-12-14T10:00:00Z', members: 2, onboarded: 1, plans: 0, saved_plans: 0, trashed_plans: 0, dinners: 0, hidden_recipes: 0 },
]
const in1 = { family_id: 'f1', family: 'Familien Prøve', plans: 6, dinners: 34 }
const in2 = { family_id: 'f2', family: 'Testesen', plans: 2, dinners: 11 }
const in3 = { family_id: 'f3', family: 'Hansen-Eksempel og børn', plans: 1, dinners: 5 }
const in4 = { family_id: 'f4', family: 'Demo', plans: 0, dinners: 0 }

export const MOCK_USERS = [
  { ...USER, ...in1, email: 'anna.proeve@example.test', joined_at: '2026-12-01T10:00:00Z', last_sign_in_at: '2026-12-12T10:00:00Z', last_active_at: '2026-12-15T07:00:00Z', ratings: 12, comments: 3, chat_messages: 1240, lists: 3, items_added: 184, items_checked: 152, push_devices: 2 },
  { ...USER, ...in1, email: 'bo@example.test', joined_at: '2026-12-01T12:00:00Z', last_sign_in_at: '2026-12-16T08:00:00Z', last_active_at: '2026-12-14T19:00:00Z', ratings: 4, chat_messages: 36, lists: 1, items_added: 22, items_checked: 61, push_devices: 1 },
  { ...USER, ...in2, email: 'carla.testesen.langtnavn@example.test', joined_at: '2026-12-05T10:00:00Z', last_sign_in_at: '2026-12-05T10:00:00Z', last_active_at: '2026-12-13T18:00:00Z', ratings: 2, comments: 1, chat_messages: 88, lists: 2, items_added: 47, items_checked: 39 },
  { ...USER, ...in2, email: 'dennis@example.test', joined_at: '2026-12-06T10:00:00Z', last_sign_in_at: '2026-12-06T10:00:00Z', onboarded: false },
  { ...USER, ...in3, email: 'eva@example.test', joined_at: '2026-12-11T10:00:00Z', last_sign_in_at: '2026-12-11T10:00:00Z', last_active_at: '2026-12-11T10:00:00Z', ratings: 1, chat_messages: 5, lists: 1, items_added: 9, items_checked: 9, push_devices: 1 },
  { ...USER, ...in4, email: 'frede@example.test', joined_at: '2026-12-14T10:00:00Z', last_sign_in_at: '2026-12-14T10:00:00Z', last_active_at: '2026-12-14T10:30:00Z', chat_messages: 3 },
  { ...USER, ...in4, email: 'gry@example.test', joined_at: '2026-12-14T11:00:00Z', last_sign_in_at: '2026-12-14T11:00:00Z', onboarded: false },
  { ...USER, email: 'solo.uden.familie@example.test', joined_at: '2025-11-20T10:00:00Z', last_sign_in_at: '2026-12-02T10:00:00Z', onboarded: false },
]

export const MOCK_EMAILS = [
  ...MOCK_USERS.map((u) => ({ email: u.email, added_at: u.joined_at, has_account: true })),
  { email: 'inviteret.men.ikke.tilmeldt@example.test', added_at: '2026-12-15T08:00:00Z', has_account: false },
  { email: 'hanne@example.test', added_at: '2026-12-10T08:00:00Z', has_account: false },
]

export const MOCK = { emails: MOCK_EMAILS, users: MOCK_USERS, families: MOCK_FAMILIES }
