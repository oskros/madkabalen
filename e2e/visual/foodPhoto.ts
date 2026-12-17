/** A generated stand-in for a dish photo: a plate seen from above on a wooden table, lit from the top left. */
export type Dish = 'tart' | 'pasta' | 'salad' | 'stew'

const FOOD: Record<Dish, { base: string; mid: string; top: string[] }> = {
  tart: { base: '#c98f3e', mid: '#e3b766', top: ['#5d7a3a', '#f1e1b0', '#8c9b4a'] },
  pasta: { base: '#e2c27a', mid: '#f0d995', top: ['#3f7a2e', '#c8402c', '#f4ecd0'] },
  salad: { base: '#5f8f3a', mid: '#8dbb55', top: ['#c9dd8a', '#b8323a', '#e9e2c4'] },
  stew: { base: '#8a3b1f', mid: '#b5582c', top: ['#e0a54a', '#f2e6c8', '#4d6b2c'] },
}

export function foodPhoto(dish: Dish, portrait = false): string {
  const [w, h] = portrait ? [800, 1100] : [1200, 800]
  const cx = w / 2
  const cy = h / 2
  const r = Math.min(w, h) * 0.36
  const f = FOOD[dish]
  const bits = Array.from({ length: 26 }, (_, i) => {
    const a = i * 2.39996
    const d = r * 0.62 * Math.sqrt((i + 0.5) / 26)
    const x = cx + Math.cos(a) * d
    const y = cy + Math.sin(a) * d
    const s = r * (0.07 + ((i * 37) % 11) / 160)
    return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${s.toFixed(1)}" ry="${(s * 0.72).toFixed(1)}" transform="rotate(${(i * 47) % 180} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${f.top[i % 3]}" opacity="0.92"/>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs>
  <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.004 0.09" numOctaves="3" seed="7"/><feColorMatrix values="0 0 0 0 0.36  0 0 0 0 0.24  0 0 0 0 0.15  0 0 0 0.55 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
  <radialGradient id="light" cx="0.3" cy="0.25" r="0.9"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="1" stop-color="#000" stop-opacity="0.35"/></radialGradient>
  <radialGradient id="plate" cx="0.42" cy="0.38" r="0.7"><stop offset="0" stop-color="#fbfaf6"/><stop offset="0.8" stop-color="#e9e5dc"/><stop offset="1" stop-color="#cfc8bb"/></radialGradient>
  <radialGradient id="food" cx="0.4" cy="0.35" r="0.75"><stop offset="0" stop-color="${f.mid}"/><stop offset="1" stop-color="${f.base}"/></radialGradient>
  <filter id="soft"><feGaussianBlur stdDeviation="${r * 0.06}"/></filter>
  <filter id="blur1"><feGaussianBlur stdDeviation="1.2"/></filter>
</defs>
<rect width="${w}" height="${h}" fill="#a0724a"/>
<rect width="${w}" height="${h}" fill="#a0724a" filter="url(#grain)"/>
<ellipse cx="${cx + r * 0.08}" cy="${cy + r * 0.12}" rx="${r * 1.32}" ry="${r * 1.32}" fill="#2a1a0e" opacity="0.45" filter="url(#soft)"/>
<circle cx="${cx}" cy="${cy}" r="${r * 1.3}" fill="url(#plate)"/>
<circle cx="${cx}" cy="${cy}" r="${r * 1.02}" fill="none" stroke="#d8d1c4" stroke-width="${r * 0.03}"/>
<circle cx="${cx}" cy="${cy}" r="${r * 0.86}" fill="url(#food)" filter="url(#blur1)"/>
<g filter="url(#blur1)">${bits}</g>
<rect x="${w * 0.78}" y="${h * 0.1}" width="${w * 0.05}" height="${h * 0.8}" rx="${w * 0.02}" fill="#d9d6d0" opacity="0.9" transform="rotate(8 ${w * 0.8} ${h / 2})"/>
<rect width="${w}" height="${h}" fill="url(#light)"/>
</svg>`
}
