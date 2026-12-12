import { defineConfig, type PlaywrightTestConfig } from '@playwright/test'
import { join } from 'node:path'
import { OUTPUT_DIR, ROOT, VAPID_PUBLIC_KEY } from '../../e2e/env'
import { MOCK_KEY, MOCK_URL } from '../../e2e/visual/world'

const PORT = 4184
const ORIGIN = `http://localhost:${PORT}`

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const DESKTOP = { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 }

const projects: PlaywrightTestConfig['projects'] = (['phone', 'desktop'] as const).flatMap((size) =>
  (['light', 'dark'] as const).map((colorScheme) => ({
    name: `${size}-${colorScheme}`,
    use: { ...(size === 'phone' ? PHONE : DESKTOP), colorScheme },
    testMatch: size === 'phone' ? /\.spec\.ts$/ : /screens\.spec\.ts$/,
  })),
)

const DIST = join(OUTPUT_DIR, 'design-dist')

export default defineConfig({
  testDir: '.',
  outputDir: join(OUTPUT_DIR, 'design-results'),
  fullyParallel: true,
  retries: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `${ORIGIN}/madkabalen/`,
    browserName: 'chromium',
    locale: 'da-DK',
    timezoneId: 'Europe/Copenhagen',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects,
  webServer: {
    command: `npx vite build --outDir ${DIST} --emptyOutDir && npx vite preview --outDir ${DIST} --port ${PORT} --strictPort`,
    url: `${ORIGIN}/madkabalen/`,
    cwd: ROOT,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      VITE_SUPABASE_URL: MOCK_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: MOCK_KEY,
      VITE_VAPID_PUBLIC_KEY: VAPID_PUBLIC_KEY,
      VITE_APP_ORIGIN: ORIGIN,
    },
  },
})
