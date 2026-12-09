export type SousVariant = 'current' | 'a' | 'b' | 'c'

const asked = new URLSearchParams(location.search).get('sous')
export const SOUS_VARIANT: SousVariant = asked === 'a' || asked === 'b' || asked === 'c' ? asked : 'current'
document.documentElement.dataset.sous = SOUS_VARIANT
