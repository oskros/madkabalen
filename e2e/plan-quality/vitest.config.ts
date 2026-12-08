import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['e2e/plan-quality/generate.ts'], environment: 'node' },
})
