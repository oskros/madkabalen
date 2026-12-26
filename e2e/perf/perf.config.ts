import { defineConfig } from '@playwright/test'
import { OUTPUT_DIR, SUPABASE_PUBLISHABLE_KEY, VAPID_PUBLIC_KEY } from '../env'
import { LOCAL_API, LOCAL_API_PORT, LOCAL_APP_PORT, LOCAL_ORIGIN, LOCAL_REST_PORT, appUrl, target } from './target'

const DIST = `${OUTPUT_DIR}/perf/dist`
const local = target() === 'local'

export default defineConfig({
  testDir: '.',
  testMatch: 'planTiming.spec.ts',
  outputDir: `${OUTPUT_DIR}/perf/results`,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: appUrl(target()), browserName: 'chromium', trace: 'off' },
  webServer: local
    ? [
        {
          command: `node e2e/perf/proxy.mjs ${LOCAL_API_PORT} ${LOCAL_REST_PORT}`,
          cwd: '../..',
          port: LOCAL_API_PORT,
          reuseExistingServer: false,
        },
        {
          command: `npx vite build --outDir ${DIST} --emptyOutDir && npx vite preview --outDir ${DIST} --host 127.0.0.1 --port ${LOCAL_APP_PORT} --strictPort`,
          cwd: '../..',
          url: appUrl('local'),
          reuseExistingServer: false,
          timeout: 180_000,
          env: {
            VITE_SUPABASE_URL: LOCAL_API,
            VITE_SUPABASE_PUBLISHABLE_KEY: SUPABASE_PUBLISHABLE_KEY,
            VITE_VAPID_PUBLIC_KEY: VAPID_PUBLIC_KEY,
            VITE_APP_ORIGIN: LOCAL_ORIGIN,
          },
        },
      ]
    : undefined,
})
