import { defineConfig, type PlaywrightTestConfig } from '@playwright/test'
import { OUTPUT_DIR } from './e2e/env'
import { MOCK_KEY, MOCK_URL } from './e2e/visual/world'

const PORT = 4183
const ORIGIN = `http://localhost:${PORT}`

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }
const DESKTOP = { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 }

const projects: PlaywrightTestConfig['projects'] = (['phone', 'desktop'] as const).flatMap((size) =>
  (['light', 'dark'] as const).map((colorScheme) => ({
    name: `${size}-${colorScheme}`,
    use: { ...(size === 'phone' ? PHONE : DESKTOP), colorScheme },
  })),
)

const DIST = `${OUTPUT_DIR}/visual-dist`

export default defineConfig({
  testDir: './e2e/visual',
  outputDir: `${OUTPUT_DIR}/visual-results`,
  fullyParallel: true,
  retries: 0,
  timeout: 60_000,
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
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      VITE_SUPABASE_URL: MOCK_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: MOCK_KEY,
      VITE_VAPID_PUBLIC_KEY: '',
      VITE_APP_ORIGIN: ORIGIN,
    },
  },
})
