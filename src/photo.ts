export const PHOTO_MAX_SIDE = 1600
export const PHOTO_MAX_BYTES = 400_000
const QUALITIES = [0.82, 0.72, 0.62, 0.52]
const SHRINK_STEP = 0.8
const SHRINK_ROUNDS = 6
const WEBP = 'image/webp'
const JPEG = 'image/jpeg'

export class PhotoError extends Error {}

export type Size = { width: number; height: number }
export type Encode = (size: Size, type: string, quality: number) => Promise<Blob | null>

export function fitSide({ width, height }: Size, max = PHOTO_MAX_SIDE): Size {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export async function encodePhoto(natural: Size, encode: Encode): Promise<Blob> {
  let size = fitSide(natural)
  let type = WEBP
  for (let round = 0; round < SHRINK_ROUNDS; round++) {
    for (const quality of QUALITIES) {
      let blob = await encode(size, type, quality)
      if (blob && blob.type !== type && type === WEBP) {
        type = JPEG
        blob = await encode(size, type, quality)
      }
      if (!blob || blob.type !== type) throw new PhotoError('encode')
      if (blob.size <= PHOTO_MAX_BYTES) return blob
    }
    size = fitSide(size, Math.round(Math.max(size.width, size.height) * SHRINK_STEP))
  }
  throw new PhotoError('too big')
}

/**
 * Redraws the photo on a canvas and encodes the pixels only, so nothing of the original file is sent: no EXIF, and so
 * no GPS position of the home where it was taken.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new PhotoError('read')
  }
  try {
    const canvas = document.createElement('canvas')
    return await encodePhoto(bitmap, (size, type, quality) => {
      canvas.width = size.width
      canvas.height = size.height
      const ctx = canvas.getContext('2d')
      if (!ctx) return Promise.resolve(null)
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, size.width, size.height)
      ctx.drawImage(bitmap, 0, 0, size.width, size.height)
      return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
    })
  } finally {
    bitmap.close()
  }
}

/** The long side Claude reads a page at without scaling it, so the boxes it gives are in the pixels sent. */
export const READ_SIDE = 1568
const READ_QUALITY = 0.85

/** A page photo as Claude gets it, and as the check screen shows it. */
export type PageShot = { data: string; type: 'image/jpeg'; width: number; height: number; url: string }

const dataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(r.result as string)
  r.onerror = () => reject(new PhotoError('read'))
  r.readAsDataURL(blob)
})

/** Upright, shrunk to READ_SIDE and redrawn, so no EXIF or GPS position leaves the phone. */
export async function shrinkForReading(file: Blob): Promise<PageShot> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new PhotoError('read')
  }
  try {
    const size = fitSide(bitmap, READ_SIDE)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new PhotoError('encode')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.drawImage(bitmap, 0, 0, size.width, size.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, JPEG, READ_QUALITY))
    if (!blob || blob.type !== JPEG) throw new PhotoError('encode')
    const url = await dataUrl(blob)
    return { data: url.slice(url.indexOf(',') + 1), type: JPEG, width: size.width, height: size.height, url }
  } finally {
    bitmap.close()
  }
}

/** The part of a page photo inside a box, as an image of its own. */
export async function cropShot(shot: PageShot, box: { x: number; y: number; width: number; height: number }): Promise<Blob> {
  const img = new Image()
  img.src = shot.url
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = box.width
  canvas.height = box.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new PhotoError('encode')
  ctx.drawImage(img, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, JPEG, READ_QUALITY))
  if (!blob) throw new PhotoError('encode')
  return blob
}

export { dataUrl as blobUrl }
