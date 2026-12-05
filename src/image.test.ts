import { describe, expect, it } from 'vitest'
import { sizedImage } from './image'

const params = (u: string) => Object.fromEntries(new URL(u).searchParams)

describe('sizedImage', () => {
  it('asks imgix for the whole photo at 900px wide, without the site crop', () => {
    const p = params(sizedImage('https://spisbedre-production-app.imgix.net/images/recipes/x_1.jpg?fit=crop&crop=focalpoint&fp-x=0.5&h=400'))
    expect(p).toEqual({ w: '900', auto: 'format,compress' })
  })

  it('shrinks an imgix width that is larger than 900', () => {
    expect(params(sizedImage('https://imgix.femina.dk/a.jpg?auto=format%2Ccompress&ar=1%3A1&w=1200'))).toEqual({ w: '900', auto: 'format,compress' })
  })

  it('never enlarges an image that is already narrower', () => {
    expect(params(sizedImage('https://imgix.femina.dk/a.jpg?w=600')).w).toBe('600')
  })

  it('asks rema1000 and Contentful for the whole photo as webp at 900', () => {
    expect(params(sizedImage('https://content-images.digital.rema1000.dk/a/b/c.jpg?w=1200&h=630&fit=fill&fm=jpg'))).toEqual({ w: '900', fm: 'webp' })
    expect(params(sizedImage('https://images.ctfassets.net/s/a/b/c.jpg'))).toMatchObject({ w: '900', fm: 'webp' })
  })

  it('uses width/height/format on the Coop image server', () => {
    expect(params(sizedImage('https://opskrifteradmin.coop.dk/media/1/x.jpg?width=1040&height=585&mode=crop&format=jpeg'))).toEqual({ width: '900', format: 'webp' })
  })

  it('caps skagenfood photos at 900 wide', () => {
    expect(params(sizedImage('https://recipes.skagenfood.dk/media/5771/x.jpg?width=1920&mode=max')).width).toBe('900')
  })

  it('asks nemlig\'s image server for the whole photo as webp at 900', () => {
    expect(params(sizedImage('https://media.umbraco.io/nemlig3/a/850x478_x.jpg?mode=crop&anchor=center&width=912&height=513'))).toEqual({ width: '900', format: 'webp' })
  })

  it('leaves other hosts and unparseable values untouched', () => {
    const wp = 'https://mummum.dk/wp-content/uploads/2025/12/x-1200x1200.jpg'
    expect(sizedImage(wp)).toBe(wp)
    expect(sizedImage('not a url')).toBe('not a url')
  })
})
