import { splitAmount } from './grocery'

// Danish recipes mark a skippable ingredient by opening the line with "evt." or "eventuelt", closing it with
// "evt." or "(evt.)", or saying "kan udelades", "kan undlades" or "valgfri". An "evt." in the middle qualifies
// the kind instead ("æggeblommer (evt. pasteuriserede)", "solbær (evt. fra frost)"), so the ingredient is still needed.
const LEADING = /^\(?(evt\.?|eventuelt)(?![\p{L}])/iu
const TRAILING = /(^|[\s,(])(evt\.?|eventuelt)\)?\s*$/iu
const ANYWHERE = /(^|[^\p{L}])(kan udelades|kan undlades|valgfri|valgfrit)(?![\p{L}])/iu

export function isOptionalLine(raw: string): boolean {
  const { item } = splitAmount(raw)
  return LEADING.test(item) || TRAILING.test(item) || ANYWHERE.test(item)
}
