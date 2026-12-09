import { describe, expect, it } from 'vitest'
import { fillsSharply, frameRatio, isPortrait, photoFrame, sizedImage } from './image'

const params = (u: string) => Object.fromEntries(new URL(u).searchParams)

describe('sizedImage', () => {
  it('asks imgix for the whole photo at up to 900px wide, without the site crop', () => {
    const p = params(sizedImage('https://spisbedre-production-app.imgix.net/images/recipes/x_1.jpg?fit=crop&crop=focalpoint&fp-x=0.5&h=400'))
    expect(p).toEqual({ w: '900', fit: 'max', auto: 'format,compress' })
  })

  it('shrinks an imgix width that is larger than 900', () => {
    expect(params(sizedImage('https://imgix.femina.dk/a.jpg?auto=format%2Ccompress&ar=1%3A1&w=1200'))).toEqual({ w: '900', fit: 'max', auto: 'format,compress' })
  })

  it('never enlarges an image that is already narrower', () => {
    expect(params(sizedImage('https://imgix.femina.dk/a.jpg?w=600')).w).toBe('600')
  })

  it('asks rema1000 and Contentful for the whole photo as webp at 900', () => {
    expect(params(sizedImage('https://content-images.digital.rema1000.dk/a/b/c.jpg?w=1200&h=630&fit=fill&fm=jpg'))).toEqual({ w: '900', fm: 'webp' })
    expect(params(sizedImage('https://images.ctfassets.net/s/a/b/c.jpg'))).toMatchObject({ w: '900', fm: 'webp' })
  })

  it('asks the Coop image server for up to 900 wide, never enlarged', () => {
    expect(params(sizedImage('https://opskrifteradmin.coop.dk/media/1/x.jpg?width=1040&height=585&mode=crop&format=jpeg'))).toEqual({ width: '900', rmode: 'min', format: 'webp' })
  })

  it('caps skagenfood photos at 900 wide', () => {
    expect(params(sizedImage('https://recipes.skagenfood.dk/media/5771/x.jpg?width=1920&mode=max')).width).toBe('900')
  })

  it('asks nemlig\'s image server for the whole photo as webp at 900', () => {
    expect(params(sizedImage('https://media.umbraco.io/nemlig3/a/850x478_x.jpg?mode=crop&anchor=center&width=912&height=513'))).toEqual({ width: '900', rmode: 'min', format: 'webp' })
  })

  it('leaves other hosts and unparseable values untouched', () => {
    const wp = 'https://mummum.dk/wp-content/uploads/2025/12/x-1200x1200.jpg'
    expect(sizedImage(wp)).toBe(wp)
    expect(sizedImage('not a url')).toBe('not a url')
  })
})

describe('fillsSharply', () => {
  const desktop = { width: 1000, height: 420 }
  const phone = { width: 350, height: 197 }

  it('accepts an image that covers the box', () => {
    expect(fillsSharply({ width: 1600, height: 900 }, desktop)).toBe(true)
    expect(fillsSharply({ width: 900, height: 506 }, phone, 2)).toBe(true)
  })

  it('tolerates a little upscaling', () => {
    expect(fillsSharply({ width: 800, height: 450 }, desktop)).toBe(true)
    expect(fillsSharply({ width: 790, height: 450 }, desktop)).toBe(false)
  })

  it('rejects a photo that cover would crop to less than 60% of its height', () => {
    expect(fillsSharply({ width: 1600, height: 1200 }, desktop)).toBe(false)
    expect(fillsSharply({ width: 1600, height: 1067 }, desktop)).toBe(true)
    expect(fillsSharply({ width: 1200, height: 1600 }, phone, 2)).toBe(false)
  })

  it('rejects a small image stretched across the banner', () => {
    expect(fillsSharply({ width: 300, height: 200 }, desktop)).toBe(false)
    expect(fillsSharply({ width: 400, height: 225 }, phone, 2)).toBe(false)
  })

  it('checks height too, for wide images in a tall box', () => {
    expect(fillsSharply({ width: 1200, height: 200 }, desktop)).toBe(false)
  })

  it('caps the pixel ratio between 1 and 2', () => {
    expect(fillsSharply({ width: 560, height: 316 }, phone, 3)).toBe(true)
    expect(fillsSharply({ width: 280, height: 158 }, phone, 0.5)).toBe(true)
    expect(fillsSharply({ width: 270, height: 158 }, phone, 0.5)).toBe(false)
  })
})

describe('isPortrait', () => {
  it('accepts clearly tall photos', () => {
    expect(isPortrait({ width: 900, height: 1200 })).toBe(true)
    expect(isPortrait({ width: 800, height: 1000 })).toBe(true)
  })

  it('keeps square and nearly square photos in the banner', () => {
    expect(isPortrait({ width: 1000, height: 1000 })).toBe(false)
    expect(isPortrait({ width: 960, height: 1000 })).toBe(false)
  })

  it('rejects wide photos', () => {
    expect(isPortrait({ width: 1600, height: 900 })).toBe(false)
  })

  it('rejects unknown dimensions', () => {
    expect(isPortrait({ width: 0, height: 0 })).toBe(false)
  })
})

describe('frameRatio', () => {
  it('follows the photo between 4:5 and 16:9', () => {
    expect(frameRatio({ width: 1200, height: 800 })).toBe(1.5)
    expect(frameRatio({ width: 1000, height: 1000 })).toBe(1)
    expect(frameRatio({ width: 800, height: 1000 })).toBe(0.8)
  })

  it('clamps tall photos to 4:5 and wide photos to 16:9', () => {
    expect(frameRatio({ width: 720, height: 1280 })).toBe(4 / 5)
    expect(frameRatio({ width: 1800, height: 600 })).toBe(16 / 9)
  })
})

describe('photoFrame', () => {
  it('fills the frame when the photo has its shape', () => {
    expect(photoFrame({ width: 1200, height: 800 }, 350, 460)).toEqual({ ratio: 1.5, cover: true })
  })

  it('crops a 3:4 photo into a 4:5 frame, losing about 6%', () => {
    expect(photoFrame({ width: 900, height: 1200 }, 350, 460)).toEqual({ ratio: 4 / 5, cover: true })
  })

  it('crops up to a fifth of a wide photo, not more', () => {
    expect(photoFrame({ width: 2200, height: 1000 }, 350, 460).cover).toBe(true)
    expect(photoFrame({ width: 2250, height: 1000 }, 350, 460).cover).toBe(false)
  })

  it('crops up to a fifth of a tall photo, not more', () => {
    expect(photoFrame({ width: 640, height: 1000 }, 350, 460).cover).toBe(true)
    expect(photoFrame({ width: 630, height: 1000 }, 350, 460).cover).toBe(false)
  })

  it('shows a 9:16 photo or a 3:1 panorama whole', () => {
    expect(photoFrame({ width: 720, height: 1280 }, 350, 460)).toEqual({ ratio: 4 / 5, cover: false })
    expect(photoFrame({ width: 1800, height: 600 }, 350, 460)).toEqual({ ratio: 16 / 9, cover: false })
  })

  it('judges the crop against the frame as capped by the height limit', () => {
    expect(photoFrame({ width: 900, height: 1200 }, 680, 704)).toEqual({ ratio: 4 / 5, cover: false })
    expect(photoFrame({ width: 1000, height: 1000 }, 680, 704)).toEqual({ ratio: 1, cover: true })
  })
})
