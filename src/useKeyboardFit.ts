import { useEffect, type RefObject } from 'react'
import { TOUCH_QUERY } from './media'

const GAP = 8
const MIN_DROP = 120
const ROOMY = 320
const SETTLE_MS = 120
const FALLBACK_MS = 400
const TAP_MS = 400
const REVEAL_DROP = 200

function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p)
    if (overflowY === 'auto' || overflowY === 'scroll') return p
  }
  return null
}

const sticky = (child: Element | null | undefined, field: HTMLElement) =>
  child instanceof HTMLElement && !child.contains(field) && getComputedStyle(child).position === 'sticky' ? child : null

/** Scrolls the field's scroll area just enough that the field and its open list sit between the area's pinned head and foot, keeping the field itself in view. */
export function revealField(el: HTMLElement) {
  const box = scroller(el)
  const head = sticky(box?.firstElementChild, el)
  const foot = sticky(box?.lastElementChild, el)
  const floor = foot ? foot.getBoundingClientRect().top : box ? box.getBoundingClientRect().bottom : window.innerHeight
  const ceiling = Math.max(box ? box.getBoundingClientRect().top : 0, head ? head.getBoundingClientRect().bottom : 0)
  const { top, bottom } = el.getBoundingClientRect()
  const by = Math.round(Math.min(bottom + GAP - floor, top - ceiling - GAP))
  if (by < 2) return
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  if (box) box.scrollBy({ top: by, behavior })
  else window.scrollBy({ top: by, behavior })
}

export function useKeyboardFit(field: RefObject<HTMLElement | null>, enabled: boolean | 'reveal' = true) {
  useEffect(() => {
    const el = field.current
    const vv = window.visualViewport
    if (!enabled || !el || !vv || !window.matchMedia(TOUCH_QUERY).matches) return
    let stop: (() => void) | null = null

    const start = () => {
      const box = scroller(el)
      let userMoved = false
      let lastHeight = vv.height
      let timer = 0
      const head = sticky(box?.firstElementChild, el)
      const foot = sticky(box?.lastElementChild, el)
      const room = foot ? { el: foot, side: 'marginTop' as const } : box ? { el: box, side: 'paddingBottom' as const } : null
      const roomBefore = room ? room.el.style[room.side] : ''
      const addRoom = (px: number) => {
        if (room) room.el.style[room.side] = `${parseFloat(getComputedStyle(room.el)[room.side]) + px}px`
      }
      const resetRoom = () => {
        if (room) room.el.style[room.side] = roomBefore
      }
      const zoomed = () => Math.abs(vv.scale - 1) > 0.01
      const barBottom = () => (el.firstElementChild ?? el).getBoundingClientRect().bottom
      const floor = () => {
        let bottom = vv.offsetTop + vv.height
        if (!box) return bottom
        bottom = Math.min(bottom, box.getBoundingClientRect().bottom)
        return foot ? Math.min(bottom, foot.getBoundingClientRect().top) : bottom
      }
      const fit = () => {
        if (zoomed()) return el.style.removeProperty('--drop-max')
        const space = floor() - barBottom() - GAP
        el.style.setProperty('--drop-max', `${Math.max(MIN_DROP, Math.round(space))}px`)
      }
      const toTop = () => {
        if (userMoved || zoomed()) return
        const ceiling = () => Math.max(vv.offsetTop, box ? box.getBoundingClientRect().top : 0, head ? head.getBoundingClientRect().bottom : 0)
        const delta = () => Math.round(el.getBoundingClientRect().top - ceiling() - GAP)
        if (Math.abs(delta()) < 2) return
        if (box) {
          const spare = box.scrollHeight - box.clientHeight - box.scrollTop
          const roomy = floor() - barBottom() >= ROOMY
          if (delta() > spare && !roomy) addRoom(delta() - spare)
          box.scrollBy({ top: delta() })
        } else window.scrollBy({ top: delta() })
        fit()
      }
      const reveal = () => {
        if (userMoved || zoomed() || !box) return fit()
        const need = Math.round(barBottom() + REVEAL_DROP + GAP - floor())
        const most = Math.round(el.getBoundingClientRect().top - Math.max(vv.offsetTop, box.getBoundingClientRect().top) - GAP)
        const by = Math.min(need, most, box.scrollHeight - box.clientHeight - box.scrollTop)
        if (by > 1) box.scrollBy({ top: by, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
        fit()
      }
      const settle = enabled === 'reveal' ? reveal : toTop
      const later = (ms: number) => {
        clearTimeout(timer)
        timer = window.setTimeout(settle, ms)
      }
      let top = box?.scrollTop ?? 0
      const onBoxScroll = () => {
        if (box) top = box.scrollTop
      }
      const trim = () => {
        if (!box) return
        resetRoom()
        const over = top - (box.scrollHeight - box.clientHeight)
        if (over > 0) addRoom(over)
        box.scrollTop = top
      }
      const onResize = () => {
        fit()
        if (vv.height < lastHeight - 1) later(SETTLE_MS)
        else if (vv.height > lastHeight + 1 && enabled !== 'reveal') trim()
        lastHeight = vv.height
      }
      const onUser = (e: Event) => {
        if (el.contains(e.target as Node)) return
        userMoved = true
        clearTimeout(timer)
      }
      fit()
      later(FALLBACK_MS)
      vv.addEventListener('resize', onResize)
      vv.addEventListener('scroll', fit)
      window.addEventListener('scroll', fit, true)
      box?.addEventListener('scroll', onBoxScroll)
      document.addEventListener('touchmove', onUser, { passive: true })
      document.addEventListener('wheel', onUser, { passive: true })
      return () => {
        clearTimeout(timer)
        vv.removeEventListener('resize', onResize)
        vv.removeEventListener('scroll', fit)
        window.removeEventListener('scroll', fit, true)
        box?.removeEventListener('scroll', onBoxScroll)
        document.removeEventListener('touchmove', onUser)
        document.removeEventListener('wheel', onUser)
        el.style.removeProperty('--drop-max')
        resetRoom()
      }
    }
    let ending = 0
    const finish = () => {
      document.removeEventListener('click', finish, true)
      clearTimeout(ending)
      ending = window.setTimeout(() => {
        if (el.contains(document.activeElement)) return
        stop?.()
        stop = null
      })
    }
    const onFocusIn = () => {
      document.removeEventListener('click', finish, true)
      clearTimeout(ending)
      if (!stop) stop = start()
    }
    const onFocusOut = (e: FocusEvent) => {
      if (el.contains(e.relatedTarget as Node | null)) return
      document.addEventListener('click', finish, true)
      clearTimeout(ending)
      ending = window.setTimeout(finish, TAP_MS)
    }
    el.addEventListener('focusin', onFocusIn)
    el.addEventListener('focusout', onFocusOut)
    if (el.contains(document.activeElement)) onFocusIn()
    return () => {
      document.removeEventListener('click', finish, true)
      clearTimeout(ending)
      el.removeEventListener('focusin', onFocusIn)
      el.removeEventListener('focusout', onFocusOut)
      stop?.()
    }
  }, [field, enabled])
}
