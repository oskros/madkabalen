export type CitrusPart = 'whole' | 'juice' | 'zest' | 'slice'

/** How the shopping list buys an ingredient (view shop_facts over table ingredient_shopping). A null field or false flag does not apply. */
export type ShopFacts = {
  buy_as: string | null
  citrus_part: CitrusPart | null
  substitute_rank: number | null
  substitute_buys: string | null
  sold_as: 'bundle' | null
  whole_joint: boolean
  per_person: boolean
  not_bought: 'tap_water' | 'equipment' | null
  tbsp_per_pack: number | null
  tin_amount: number | null
  tin_unit: 'g' | 'dl' | null
  fillet_g: number | null
  fillets_per_tin: number | null
  piece_g: number | null
  plural: string | null
  juice_tbsp: number | null
  zest_tbsp: number | null
  slices: number | null
  juice_bottled: boolean
  staple: boolean
  vague: boolean
  sold_frozen: boolean
  keeps_chilled: boolean
  freezer_bread: boolean
  shelf_fish: boolean
  frozen: boolean
  /** The store section where it differs from the food kind: bacon in chilled, bread in bread. */
  shop_category?: string | null
  /** The ingredient's food kind (meat, fish, grain, ...), which its store section may differ from. */
  kind?: string | null
  /** The unit the list shows it in when recipes measure it in different ways. */
  buy_unit?: BuyUnit | null
  /** What one of a unit (stk, fed, dl, bundt, ...) weighs in grams for this ingredient; antal is what a bare count weighs where it is not a stk. */
  unit_g?: Record<string, number> | null
  /** Set where the buy unit is a pack bought whole (bundt, potte): the share of a pack the leftovers of the last pack cover. */
  pack_margin?: number | null
  /** Words that make a count of this ingredient mean another unit: "1 helt hvidløg" is a stk, a head; "1 stk. lille fed hvidløg" a fed. */
  count_words?: Record<string, string> | null
  /** The largest stk count on a recipe line that still counts whole pieces; above it, stk counts what a bare count does: "4 stk. hvidløg" is 4 fed. */
  stk_head_max?: number | null
}

export type BuyUnit = 'g' | 'dl' | 'stk' | 'fed' | 'bundt' | 'potte'

export type Facts = ShopFacts | null | undefined

/** The shopping-list key a recipe ingredient is bought under. */
export const listKeyOf = (ingredient: string, facts: Pick<ShopFacts, 'buy_as'> | null | undefined): string => facts?.buy_as ?? ingredient
