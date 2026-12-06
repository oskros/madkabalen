import { splitAmount } from './grocery'

// Danish recipes mark a skippable ingredient by opening the line with "evt." or "eventuelt", closing it with
// "evt." or "(evt.)", or saying "kan udelades", "kan undlades" or "valgfri". An "evt." in the middle qualifies
// the kind instead ("æggeblommer (evt. pasteuriserede)", "solbær (evt. fra frost)"), so the ingredient is still needed.
const leading = /^\(?(evt\.?|eventuelt)(?![\p{L}])/iu
const trailing = /(^|[\s,(])(evt\.?|eventuelt)\)?\s*$/iu
const anywhere = /(^|[^\p{L}])(kan udelades|kan undlades|valgfri|valgfrit)(?![\p{L}])/iu

export function isOptionalLine(raw: string): boolean {
  const { item } = splitAmount(raw)
  return leading.test(item) || trailing.test(item) || anywhere.test(item)
}
