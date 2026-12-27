import { expect, test, type Page, type Route, type TestInfo, type WebSocketRoute } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import { NOW } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.LIVE_VOICE_SHOTS

const SAID = 'Vi mangler rødkål, flæskesteg og to liter letmælk.'

async function fakeMicrophone(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
      configurable: true,
      value: async () => {
        const ctx = new AudioContext()
        await ctx.resume()
        const tone = ctx.createOscillator()
        const gain = ctx.createGain()
        gain.gain.setValueAtTime(0, ctx.currentTime)
        gain.gain.setValueAtTime(0.4, ctx.currentTime + 0.4)
        const out = ctx.createMediaStreamDestination()
        tone.connect(gain).connect(out)
        tone.start()
        return out.stream
      },
    })
  })
}

async function voiceOn(page: Page, live: boolean, uploads: string[] = []) {
  await page.route('**/functions/v1/chat/transcribe**', (route: Route) => {
    const cors = { 'access-control-allow-origin': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ voice: true, live }) })
    uploads.push(route.request().url())
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ text: 'to løg og en pakke fløde', budget: { spent: 2000, budget: 150000 } }) })
  })
}

async function chatAnswers(page: Page, asked: string[]) {
  await page.route('**/functions/v1/chat', (route: Route) => {
    const cors = { 'access-control-allow-origin': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    asked.push((route.request().postDataJSON() as { text: string }).text)
    return route.fulfill({
      status: 200, headers: cors, contentType: 'application/x-ndjson',
      body: `${JSON.stringify({ type: 'done', reply: 'Skrevet på listen.', changes: [], budget: { spent: 9000, budget: 150000 } })}\n`,
    })
  })
}

const event = (e: Record<string, unknown>) => JSON.stringify(e)

/** Plays the listen relay: words arrive with the first audio, the final text and done on finish. */
async function relay(page: Page, opts: { refuse?: boolean } = {}) {
  const fromApp: string[] = []
  let audio = 0
  let socket: WebSocketRoute | null = null
  await page.routeWebSocket(/\/functions\/v1\/listen/, (ws) => {
    socket = ws
    ws.onMessage((message) => {
      if (typeof message !== 'string') {
        audio++
        if (audio === 1) {
          ws.send(event({ type: 'ready' }))
          ws.send(event({ type: 'delta', item: 'a', text: 'Vi mangler ' }))
          ws.send(event({ type: 'delta', item: 'a', text: 'rødkål, flæskesteg' }))
        }
        return
      }
      const e = JSON.parse(message) as { type: string }
      fromApp.push(e.type)
      if (e.type === 'finish') {
        ws.send(event({ type: 'final', item: 'a', text: SAID }))
        ws.send(event({ type: 'done', budget: { spent: 6250, budget: 150000 } }))
        ws.close()
      }
      if (e.type === 'cancel') {
        ws.send(event({ type: 'done', budget: null }))
        ws.close()
      }
    })
    if (opts.refuse) {
      ws.send(event({ type: 'refused', status: 503, error: 'Tale er ikke slået til.', budget: null }))
      ws.close()
    }
  })
  return { fromApp, audio: () => audio, socket: () => socket }
}

async function openSous(page: Page) {
  await page.locator('.sous-tab, .sous-fab').filter({ visible: true }).click()
  const sous = page.getByRole('dialog', { name: 'Sous' })
  await expect(sous).toBeVisible()
  return sous
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = info.project.name.startsWith('phone') ? 'phone' : 'pc'
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await page.locator('.chat-field').screenshot({ path: join(SHOTS, `${name}-${size}-${dark}.png`), animations: 'disabled', caret: 'hide' })
  await page.screenshot({ path: join(SHOTS, `${name}-${size}-${dark}-page.png`), animations: 'disabled', caret: 'hide' })
}

test('the words show in the field while speaking, and Send works without stopping first', async ({ page }, info) => {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
  await fakeMicrophone(page)
  const { unknown, errors } = await boot(page, { hash: '#madplan' }, false)
  const asked: string[] = []
  await voiceOn(page, true)
  await chatAnswers(page, asked)
  const server = await relay(page)
  const sous = await openSous(page)
  const field = sous.getByRole('textbox', { name: 'Besked til Sous' })

  await sous.getByRole('button', { name: 'Tal', exact: true }).click()
  await expect(field).toHaveValue('Vi mangler rødkål, flæskesteg')
  await expect(sous.getByRole('button', { name: 'Stop', exact: true })).toBeEnabled()
  await expect(sous.getByRole('button', { name: 'Annullér' })).toBeVisible()
  await expect(sous.getByRole('button', { name: 'Tal', exact: true })).toHaveCount(0)
  await expect(sous.locator('.chat-wave > span')).toHaveCount(24)
  const send = sous.getByRole('button', { name: 'Send til Sous' })
  await expect(send).toBeEnabled()
  for (const b of await sous.locator('.chat-actions button').all()) {
    const box = (await b.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
  }
  await shot(page, info, 'live-recording')

  await send.click()
  await expect(sous.locator('.chat-msg.assistant', { hasText: 'Skrevet på listen.' })).toBeVisible()
  expect(asked).toEqual([SAID])
  expect(server.fromApp).toEqual(['finish'])
  expect(server.audio()).toBeGreaterThan(0)
  await expect(field).toHaveValue('')
  await expect(sous.getByRole('button', { name: 'Tal', exact: true })).toBeVisible()
  await shot(page, info, 'live-sent')
  expect([...unknown].filter((u) => !u.includes('/functions/v1/')), 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('Stop keeps the spoken text in the field to edit, without sending', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-light', 'behaviour only')
  await fakeMicrophone(page)
  await boot(page, { hash: '#madplan' }, false)
  const asked: string[] = []
  await voiceOn(page, true)
  await chatAnswers(page, asked)
  await relay(page)
  const sous = await openSous(page)
  const field = sous.getByRole('textbox', { name: 'Besked til Sous' })
  await field.fill('Hej Sous.')
  await sous.getByRole('button', { name: 'Tal', exact: true }).click()
  await expect(field).toHaveValue('Hej Sous. Vi mangler rødkål, flæskesteg')
  await sous.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(field).toHaveValue(`Hej Sous. ${SAID}`)
  await expect(field).toBeEditable()
  expect(asked).toEqual([])
})

test('Annullér drops what was said and gives back what was typed', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-light', 'behaviour only')
  await fakeMicrophone(page)
  await boot(page, { hash: '#madplan' }, false)
  await voiceOn(page, true)
  const server = await relay(page)
  const sous = await openSous(page)
  const field = sous.getByRole('textbox', { name: 'Besked til Sous' })
  await field.fill('Hej')
  await sous.getByRole('button', { name: 'Tal', exact: true }).click()
  await expect(field).toHaveValue('Hej Vi mangler rødkål, flæskesteg')
  await sous.getByRole('button', { name: 'Annullér' }).click()
  await expect(field).toHaveValue('Hej')
  await expect(sous.getByRole('button', { name: 'Tal', exact: true })).toBeVisible()
  await expect.poll(() => server.fromApp).toEqual(['cancel'])
})

test('when the live stream is refused, the recording is uploaded the old way', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-light', 'behaviour only')
  await fakeMicrophone(page)
  await boot(page, { hash: '#madplan' }, false)
  const uploads: string[] = []
  await voiceOn(page, true, uploads)
  await relay(page, { refuse: true })
  const sous = await openSous(page)
  const field = sous.getByRole('textbox', { name: 'Besked til Sous' })
  await sous.getByRole('button', { name: 'Tal', exact: true }).click()
  await expect(sous.getByRole('button', { name: 'Stop', exact: true })).toBeEnabled()
  await page.clock.setFixedTime(new Date(new Date(NOW).getTime() + 3000))
  await sous.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(field).toHaveValue('to løg og en pakke fløde')
  expect(uploads).toHaveLength(1)
})

test('without live support the old record-then-transcribe flow stays', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-light', 'behaviour only')
  await fakeMicrophone(page)
  await boot(page, { hash: '#madplan' }, false)
  const uploads: string[] = []
  await voiceOn(page, false, uploads)
  const sous = await openSous(page)
  await sous.getByRole('button', { name: 'Tal', exact: true }).click()
  await expect(sous.locator('.chat-voice')).toContainText('/ 0:30')
  await expect(sous.getByRole('textbox', { name: 'Besked til Sous' })).toBeHidden()
  await page.clock.setFixedTime(new Date(new Date(NOW).getTime() + 3000))
  await sous.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(sous.getByRole('textbox', { name: 'Besked til Sous' })).toHaveValue('to løg og en pakke fløde')
  expect(uploads).toHaveLength(1)
})
