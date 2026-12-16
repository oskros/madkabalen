import { afterEach, describe, expect, it, vi } from 'vitest'
import { encodePhoto, fitSide, PHOTO_MAX_BYTES, PHOTO_MAX_SIDE, PhotoError, shrinkPhoto, type Encode } from './photo'

function fakeEncoder({ webp = true, bytesPerPixel = 0.5 } = {}) {
  const calls: { width: number; height: number; type: string; quality: number }[] = []
  const encode: Encode = async (size, type, quality) => {
    calls.push({ ...size, type, quality })
    const out = type === 'image/webp' && !webp ? 'image/png' : type
    return new Blob([new Uint8Array(Math.round(size.width * size.height * bytesPerPixel * quality))], { type: out })
  }
  return { encode, calls }
}

describe('fitSide', () => {
  it('scales the long side down to 1600 px and keeps the shape', () => {
    expect(fitSide({ width: 4032, height: 3024 })).toEqual({ width: 1600, height: 1200 })
    expect(fitSide({ width: 3024, height: 4032 })).toEqual({ width: 1200, height: 1600 })
    expect(fitSide({ width: 800, height: 600 })).toEqual({ width: 800, height: 600 })
  })
})

describe('encodePhoto', () => {
  it('sends a phone photo as WebP at most 1600 px and under the byte cap', async () => {
    const { encode, calls } = fakeEncoder({ bytesPerPixel: 0.3 })
    const blob = await encodePhoto({ width: 4032, height: 3024 }, encode)
    expect(blob.type).toBe('image/webp')
    expect(blob.size).toBeLessThanOrEqual(PHOTO_MAX_BYTES)
    expect(Math.max(calls.at(-1)!.width, calls.at(-1)!.height)).toBeLessThanOrEqual(PHOTO_MAX_SIDE)
    expect(calls.at(-1)).toMatchObject({ width: 1600, height: 1200 })
  })

  it('lowers the quality, then the size, until it fits', async () => {
    const { encode, calls } = fakeEncoder({ bytesPerPixel: 0.6 })
    const blob = await encodePhoto({ width: 4000, height: 3000 }, encode)
    expect(blob.size).toBeLessThanOrEqual(PHOTO_MAX_BYTES)
    expect(calls.slice(0, 4).map((c) => c.quality)).toEqual([0.82, 0.72, 0.62, 0.52])
    expect(calls.at(-1)!.width).toBeLessThan(1600)
    expect(calls.at(-1)!.width / calls.at(-1)!.height).toBeCloseTo(4 / 3, 2)
  })

  it('falls back to JPEG where the browser cannot write WebP', async () => {
    const { encode } = fakeEncoder({ webp: false, bytesPerPixel: 0.3 })
    const blob = await encodePhoto({ width: 2000, height: 1500 }, encode)
    expect(blob.type).toBe('image/jpeg')
  })

  it('gives up on a photo that cannot get small enough', async () => {
    const { encode } = fakeEncoder({ bytesPerPixel: 50 })
    await expect(encodePhoto({ width: 4000, height: 3000 }, encode)).rejects.toBeInstanceOf(PhotoError)
  })
})

describe('shrinkPhoto', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends only the redrawn pixels, never the original file and its EXIF', async () => {
    const exif = new TextEncoder().encode('\xff\xd8\xff\xe1Exif\0\0GPSLatitude 55.6761 GPSLongitude 12.5683')
    const original = new Blob([exif, new Uint8Array(3_000_000)], { type: 'image/jpeg' })
    const close = vi.fn()
    const drawn: Blob[] = []
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 4032, height: 3024, close })))
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0, height: 0,
        getContext: () => ({ fillRect: () => {}, drawImage: () => {}, fillStyle: '' }),
        toBlob(cb: (b: Blob) => void, type: string) {
          const b = new Blob([new Uint8Array(200_000)], { type })
          drawn.push(b)
          cb(b)
        },
      }),
    })
    const out = await shrinkPhoto(original)
    expect(drawn).toContain(out)
    expect(out.size).toBeLessThanOrEqual(PHOTO_MAX_BYTES)
    const bytes = new TextDecoder('latin1').decode(new Uint8Array(await out.arrayBuffer()))
    expect(bytes).not.toContain('Exif')
    expect(bytes).not.toContain('GPS')
    expect(close).toHaveBeenCalled()
  })

  it('says it cannot read a file that is not an image', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('InvalidStateError') }))
    await expect(shrinkPhoto(new Blob(['hej'], { type: 'text/plain' }))).rejects.toThrow(PhotoError)
  })
})
