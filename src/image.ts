const WIDTH = 900

type Cdn = { w: string; drop: string[]; set: (p: URLSearchParams) => void }

const CDNS: [RegExp, Cdn][] = [
  [/\.imgix\.net$|^imgix\.femina\.dk$/, {
    w: 'w', drop: ['h', 'ar', 'fit', 'crop', 'fp-x', 'fp-y', 'fp-z', 'rect'], set: (p) => {
      p.set('fit', 'max')
      p.set('auto', 'format,compress')
    },
  }],
  [/^content-images\.digital\.rema1000\.dk$|^images\.ctfassets\.net$/, { w: 'w', drop: ['h', 'fit', 'f'], set: (p) => p.set('fm', 'webp') }],
  [/^opskrifteradmin\.coop\.dk$|^recipes\.skagenfood\.dk$|^media\.umbraco\.io$/, { w: 'width', drop: ['height', 'mode', 'anchor', 'rxy', 'center'], set: (p) => {
    p.set('rmode', 'min')
    p.set('format', 'webp')
  } }],
]

export function sizedImage(src: string, width = WIDTH): string {
  let url: URL
  try {
    url = new URL(src)
  } catch {
    return src
  }
  const cdn = CDNS.find(([host]) => host.test(url.hostname))?.[1]
  if (!cdn) return src
  const p = url.searchParams
  cdn.drop.forEach((k) => p.delete(k))
  if ((Number(p.get(cdn.w)) || Infinity) > width) p.set(cdn.w, String(width))
  cdn.set(p)
  return url.toString()
}

type Size = { width: number; height: number }

export const MIN_KEPT = 0.6

export function keptByCover(natural: Size, box: Size): number {
  const img = natural.width / natural.height
  const frame = box.width / box.height
  return Math.min(img / frame, frame / img)
}

export function isPortrait(natural: Size): boolean {
  return natural.width > 0 && natural.height > 0 && natural.width / natural.height < 0.95
}

export function fillsSharply(natural: Size, box: Size, dpr = 1): boolean {
  const need = Math.min(Math.max(dpr, 1), 2) * 0.8
  return natural.width >= box.width * need && natural.height >= box.height * need && keptByCover(natural, box) >= MIN_KEPT
}

export const FRAME_MIN = 4 / 5
export const FRAME_MAX = 16 / 9
export const CROP_MAX = 0.2

export function frameRatio(natural: Size): number {
  return Math.min(FRAME_MAX, Math.max(FRAME_MIN, natural.width / natural.height))
}

/** On a phone the photo frame takes the photo's own shape within 4:5 to 16:9, and fills the frame only if that crops away at most a fifth of the photo. */
export function photoFrame(natural: Size, width: number, maxHeight: number): { ratio: number; cover: boolean } {
  const ratio = frameRatio(natural)
  const box = { width, height: Math.min(width / ratio, maxHeight) }
  return { ratio, cover: 1 - keptByCover(natural, box) <= CROP_MAX + 1e-9 }
}
