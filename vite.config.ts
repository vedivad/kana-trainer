import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// Served at the root locally; GitHub Pages serves it under /kana-trainer/, which
// the deploy workflow passes in. The manifest's start_url and scope follow it.
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // A new version waits until the app applies it from the tabs (ui/appUpdate.ts),
      // so it never reloads in the middle of a session.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Kana Trainer',
        short_name: 'Kana',
        description: 'Learn hiragana and katakana with spaced repetition.',
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#fafaf9',
        theme_color: '#1c1917',
        // PNGs for browsers and launchers that don't use the SVG; the maskable one
        // is full-bleed with the glyph inside the safe zone, for Android's shapes.
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache everything so the app works fully offline after first load,
        // including audio clips and stroke data added in later phases.
        globPatterns: ['**/*.{js,css,html,svg,png,json,mp3,ogg,opus,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    // "Today" is a local calendar day; pin the zone so tests are deterministic.
    env: { TZ: 'UTC' },
  },
});
