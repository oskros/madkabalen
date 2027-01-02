/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const version: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version

const base = '/madkabalen/'

function csp(env: Record<string, string>): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: (html) => {
      if (!env.VITE_SUPABASE_URL) throw new Error('VITE_SUPABASE_URL is not set')
      const api = new URL(env.VITE_SUPABASE_URL).origin
      const app = `${new URL(env.VITE_APP_ORIGIN || 'https://oskros.github.io').origin}${base}`
      const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => ` 'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join('')
      const policy = [
        "default-src 'none'",
        `script-src ${app}assets/${inline}`,
        `style-src ${app}assets/ 'unsafe-inline'`,
        `img-src data: https: ${app}staples/`,
        `font-src ${app}assets/`,
        `manifest-src ${app}manifest.webmanifest`,
        `worker-src ${app}sw.js`,
        `frame-src ${app}madmatik.html`,
        `connect-src ${['rest', 'auth', 'functions', 'storage'].map((p) => `${api}/${p}/v1/`).join(' ')} ${api.replace(/^http/, 'ws')}/realtime/v1/ ${api.replace(/^http/, 'ws')}/functions/v1/listen`,
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; ')
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`)
    },
  }
}

export default defineConfig(({ mode }) => ({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  test: { include: ['src/**/*.test.{ts,tsx}'], setupFiles: ['src/testSetup.ts'], css: { include: [/\.css\?raw$/] } },
  plugins: [
    react(),
    csp(loadEnv(mode, process.cwd())),
    VitePWA({
      registerType: 'autoUpdate',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      includeAssets: ['icon.svg', 'favicon-16.svg', 'apple-touch-icon.png', 'badge-96.png'],
      manifest: {
        name: 'Madkabalen',
        short_name: 'Madkabalen',
        description: 'Får ugen til at gå op.',
        lang: 'da',
        theme_color: '#0D1714',
        background_color: '#0D1714',
        display: 'standalone',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
}))
