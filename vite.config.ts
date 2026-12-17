/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { jasyBrowser } from './vite-plugins/jasy-browser.ts'

// https://vite.dev/config/
export default defineConfig({
  // Unit tests run @jasy/e-invoice natively in Node, so the browser shim is only for dev/build.
  plugins: [react(), tailwindcss(), ...(process.env.VITEST ? [] : [jasyBrowser()])],
  base: './',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 30_000,
  },
})
