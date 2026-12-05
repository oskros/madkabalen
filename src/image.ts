const WIDTH = 900

type Cdn = { w: string; h: string; set: (p: URLSearchParams) => void }

const cdns: [RegExp, Cdn][] = [
  [/\.imgix\.net$|^imgix\.femina\.dk$/, { w: 'w', h: 'h', set: (p) => p.set('auto', 'format,compress') }],
  [/^content-images\.digital\.rema1000\.dk$|^images\.ctfassets\.net$/, { w: 'w', h: 'h', set: (p) => p.set('fm', 'webp') }],
  [/^opskrifteradmin\.coop\.dk$/, { w: 'width', h: 'height', set: (p) => p.set('format', 'webp') }],
]

export function sizedImage(src: string, width = WIDTH): string {
  let url: URL
  try {
    url = new URL(src)
  } catch {
    return src
  }
  const cdn = cdns.find(([host]) => host.test(url.hostname))?.[1]
  if (!cdn) return src
  const p = url.searchParams
  const current = Number(p.get(cdn.w)) || Infinity
  if (current > width) {
    const h = Number(p.get(cdn.h))
    if (h && Number.isFinite(current)) p.set(cdn.h, String(Math.round((h * width) / current)))
    p.set(cdn.w, String(width))
  }
  cdn.set(p)
  return url.toString()
}
