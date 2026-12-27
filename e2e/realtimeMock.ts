import type { Page, WebSocketRoute } from '@playwright/test'

/** Answers the page's realtime socket in place of the server, and sends Broadcast changes as the database triggers do. */
export async function mockRealtime(page: Page) {
  const joined: { ws: WebSocketRoute; topic: string; joinRef: string | null; array: boolean }[] = []
  await page.routeWebSocket(/\/realtime\/v1\//, (ws) => {
    ws.onMessage((message) => {
      const msg = JSON.parse(String(message))
      if (Array.isArray(msg)) {
        const [joinRef, ref, topic, event] = msg
        if (event === 'phx_join') joined.push({ ws, topic, joinRef, array: true })
        if (event === 'phx_join' || event === 'heartbeat' || event === 'access_token') ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]))
      } else if (msg.event === 'phx_join' || msg.event === 'heartbeat' || msg.event === 'access_token') {
        if (msg.event === 'phx_join') joined.push({ ws, topic: msg.topic, joinRef: msg.join_ref, array: false })
        ws.send(JSON.stringify({ topic: msg.topic, event: 'phx_reply', ref: msg.ref, join_ref: msg.join_ref, payload: { status: 'ok', response: {} } }))
      }
    })
  })
  return {
    joined: (suffix: string) => joined.some((j) => j.topic.endsWith(suffix)),
    broadcast(suffix: string, payload: Record<string, unknown>) {
      const body = { type: 'broadcast', event: 'change', payload }
      for (const j of joined.filter((x) => x.topic.endsWith(suffix))) {
        j.ws.send(JSON.stringify(j.array ? [j.joinRef, null, j.topic, 'broadcast', body] : { topic: j.topic, event: 'broadcast', ref: null, join_ref: j.joinRef, payload: body }))
      }
    },
  }
}
