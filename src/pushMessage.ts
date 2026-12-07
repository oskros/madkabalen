export type PushMessage = { title: string; body?: string; url: string; tag?: string }

const appHash = /^#(madplan|lister)(\/[\w-]+)?$/

export const safeHash = (h: unknown): string => (typeof h === 'string' && appHash.test(h) ? h : '#madplan')

export function pushMessage(text: string | undefined): PushMessage {
  try {
    const m = JSON.parse(text ?? '') as Partial<PushMessage>
    return {
      title: typeof m.title === 'string' && m.title ? m.title : 'Madplan',
      body: typeof m.body === 'string' ? m.body : undefined,
      url: safeHash(m.url),
      tag: typeof m.tag === 'string' ? m.tag : undefined,
    }
  } catch {
    return { title: 'Madplan', url: '#madplan' }
  }
}
