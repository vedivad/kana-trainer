import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Kana Trainer',
        short_name: 'Kana',
        description: 'Learn hiragana and katakana with spaced repetition.',
        lang: 'en',
        start_url: '/',
        display: 'standalone',
        background_color: '#fafaf9',
        theme_color: '#1c1917',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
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
