const SENTENCE_END = /(?<=[.!?])\s+(?=["„«(]?[A-ZÆØÅ])/

export function splitSteps(steps: string[], maxLength = 200): string[] {
  return steps.flatMap((step) => {
    const text = step.trim().replace(/\s+/g, ' ')
    if (text.length <= maxLength * 1.2) return text ? [text] : []
    const chunks: string[] = []
    for (const sentence of text.split(SENTENCE_END)) {
      const last = chunks.length - 1
      if (last >= 0 && chunks[last].length + 1 + sentence.length <= maxLength) chunks[last] += ` ${sentence}`
      else chunks.push(sentence)
    }
    return chunks
  })
}
