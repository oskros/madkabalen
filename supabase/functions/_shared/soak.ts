/** A recipe line of a legume that must soak, from `recipe_soak_lines`. */
export type SoakLine = {
  line_index: number
  /** The line weighs the legumes soaked, not dried. */
  soaked: boolean
  /** The dried weight the line asks for, at the recipe's own servings; null when the line is not weighed. */
  dried_grams: number | null
  /** The recipe's soak note with `{g}` where the dried weight goes; set when the note came from the catalogue. */
  note: string | null
}

/** A weight as a kitchen scale is read: 5 g steps under 50 g, then 10 g. */
export function soakGrams(g: number): string {
  if (g >= 1000) return `${String(Math.round(g / 100) / 10).replace('.', ',')} kg`
  const step = g < 50 ? 5 : 10
  return `${Math.max(step, Math.round(g / step) * step)} g`
}

/** "ca. 150 g tørrede", for a line that weighs its legumes soaked. */
export const driedText = (line: SoakLine, factor: number): string | null =>
  line.soaked && line.dried_grams ? `ca. ${soakGrams(line.dried_grams * factor)} tørrede` : null

/** The soak note naming how much to soak, `factor` times the recipe; null when a line of it has no weight. */
export function soakNote(lines: SoakLine[], factor: number): string | null {
  const noted = lines.filter((l) => l.note)
  if (!noted.length || noted.some((l) => l.note !== noted[0].note || !l.dried_grams)) return null
  const total = noted.reduce((n, l) => n + l.dried_grams!, 0) * factor
  return noted[0].note!.replace('{g}', soakGrams(total))
}

/** The factor a recipe's amounts scale by for `servings`; a recipe that states no servings keeps its amounts. */
export function servingsFactor(stated: string | null, servings: number): number {
  const own = Number(stated?.match(/\d+/)?.[0] ?? 0)
  return own > 0 ? servings / own : 1
}
