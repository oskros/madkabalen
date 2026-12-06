const named = new Set(['salt', 'peber', 'sort peber', 'flagesalt', 'sukker', 'honning', 'hvidløg', 'tahin', 'tahini', 'balsamico', 'hvid balsamico'])
const pattern = /(eddike|bouillon|bouillonterning|bouillonterninger|fond)$/

export function isStaple(item: { key: string; category: string }) {
  return item.category === 'spice' || item.category === 'oil' || named.has(item.key) || pattern.test(item.key)
}
