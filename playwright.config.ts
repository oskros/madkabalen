import { defineConfig, type PlaywrightTestConfig } from '@playwright/test'
import { API_URL, authFile, BASE_URL, LOCAL, LOCAL_API_PORT, ORIGIN, OUTPUT_DIR, PORT, SUPABASE_PUBLISHABLE_KEY, VAPID_PUBLIC_KEY } from './e2e/env'

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }
const DESKTOP = { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 }

const projects: PlaywrightTestConfig['projects'] = (['phone', 'desktop'] as const).flatMap((size) =>
  (['light', 'dark'] as const).map((colorScheme) => ({
    name: `${size}-${colorScheme}`,
    use: { ...(size === 'phone' ? PHONE : DESKTOP), colorScheme },
  })),
)

const DIST = `${OUTPUT_DIR}/dist`

export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/visual/**',
  outputDir: `${OUTPUT_DIR}/results`,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['json', { outputFile: `${OUTPUT_DIR}/results.json` }], ['html', { outputFolder: `${OUTPUT_DIR}/report`, open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL: BASE_URL,
    storageState: authFile('e2e-1'),
    browserName: 'chromium',
    locale: 'da-DK',
    timezoneId: 'Europe/Copenhagen',
    serviceWorkers: 'allow',
    trace: 'retain-on-failure',
  },
  projects,
  webServer: [...(LOCAL ? [{ command: `node e2e/perf/proxy.mjs ${LOCAL_API_PORT} 54430`, port: LOCAL_API_PORT, reuseExistingServer: false }] : []), {
    command: `npx vite build --outDir ${DIST} --emptyOutDir && npx vite preview --outDir ${DIST} --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      VITE_SUPABASE_URL: API_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: SUPABASE_PUBLISHABLE_KEY,
      VITE_VAPID_PUBLIC_KEY: VAPID_PUBLIC_KEY,
      VITE_APP_ORIGIN: ORIGIN,
    },
  }],
})
