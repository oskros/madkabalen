export type CitrusPart = 'whole' | 'juice' | 'zest' | 'slice'

// Juice, zest and slices are bought as whole fruit.
export const CITRUS_PARTS: Record<string, [string, CitrusPart]> = {
  citron: ['citron', 'whole'], citronsaft: ['citron', 'juice'], citronjuice: ['citron', 'juice'],
  citronskal: ['citron', 'zest'], citronskræl: ['citron', 'zest'], citronskive: ['citron', 'slice'],
  lime: ['lime', 'whole'], limefrugt: ['lime', 'whole'], limesaft: ['lime', 'juice'], limejuice: ['lime', 'juice'],
  limeskal: ['lime', 'zest'], limeskiver: ['lime', 'slice'],
  appelsin: ['appelsin', 'whole'], appelsinsaft: ['appelsin', 'juice'], appelsinskal: ['appelsin', 'zest'],
}

// Products close enough to buy as one, under the group's key.
export const SUBSTITUTE_MEMBERS: Record<string, string[]> = {
  fløde: ['piskefløde', 'fløde', 'madlavningsfløde', 'madfløde', 'kaffefløde'],
  mælk: ['mælk', 'sødmælk', 'letmælk', 'minimælk', 'skummetmælk'],
}

/** The shopping-list key a recipe ingredient is bought under. */
export function listKeyOf(ingredient: string): string {
  const group = Object.keys(SUBSTITUTE_MEMBERS).find((k) => SUBSTITUTE_MEMBERS[k].includes(ingredient)) ?? ingredient
  return CITRUS_PARTS[group]?.[0] ?? group
}
