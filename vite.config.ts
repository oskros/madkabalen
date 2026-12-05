import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

function csp(supabaseUrl: string | undefined): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: (html) => {
      if (!supabaseUrl) throw new Error('VITE_SUPABASE_URL is not set')
      const origin = new URL(supabaseUrl).origin
      const policy = [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: https:",
        "font-src 'self'",
        `connect-src 'self' ${origin} ${origin.replace(/^http/, 'ws')}`,
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; ')
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`)
    },
  }
}

export default defineConfig(({ mode }) => ({
  base: '/madplan/',
  plugins: [
    react(),
    csp(loadEnv(mode, process.cwd()).VITE_SUPABASE_URL),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Madplan',
        short_name: 'Madplan',
        description: 'Ugens aftensmad, klar på et øjeblik.',
        lang: 'da',
        theme_color: '#F6F8F5',
        background_color: '#F6F8F5',
        display: 'standalone',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/madplan/index.html',
      },
    }),
  ],
}))
