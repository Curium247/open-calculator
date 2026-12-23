import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// GitHub Pages serves the app from /<repo>/, so deploy.yml sets BASE_PATH.
const base = process.env.BASE_PATH ?? '/'

export default defineConfig(({ mode }) => ({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // The Android app ships its files inside the APK, where a second cache could only go stale.
      disable: mode === 'android',
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Open Calculator',
        short_name: 'OpenCalc',
        description: 'Scientific and graphing calculator for high-school math, in English and Hebrew.',
        theme_color: '#1d3fbb',
        background_color: '#f6f8fc',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        categories: ['education', 'utilities'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globIgnores: ['unsupported.html'],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 4_000_000,
      },
    }),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: mode === 'android' ? 'dist-android' : 'dist',
    // Libraries change rarely, so they get their own long-lived chunks.
    rolldownOptions: { output: { codeSplitting: { groups: [
      { name: 'math', test: /node_modules[\\/](mathjs|fraction\.js|decimal\.js|complex\.js|typed-function|@babel)[\\/]/ },
      { name: 'katex', test: /node_modules[\\/]katex[\\/]/ },
      { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|zustand|framer-motion|motion-dom|motion-utils)[\\/]/ },
    ] } } },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    // Mounting the whole app takes a while on a busy machine.
    testTimeout: 20_000,
  },
}))
