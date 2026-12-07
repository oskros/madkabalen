export type PushMessage = { title: string; body?: string; url: string; tag?: string }

const safeHash = /^#(madplan|lister)(\/[\w-]+)?$/

export function pushMessage(text: string | undefined): PushMessage {
  try {
    const m = JSON.parse(text ?? '') as Partial<PushMessage>
    return {
      title: typeof m.title === 'string' && m.title ? m.title : 'Madplan',
      body: typeof m.body === 'string' ? m.body : undefined,
      url: typeof m.url === 'string' && safeHash.test(m.url) ? m.url : '#madplan',
      tag: typeof m.tag === 'string' ? m.tag : undefined,
    }
  } catch {
    return { title: 'Madplan', url: '#madplan' }
  }
}
