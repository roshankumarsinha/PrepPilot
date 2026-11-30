/**
 * Settings for Vite (the web dev server and build) and for the web tests.
 *
 * The important part is the PROXY: the browser calls /api/health, and Vite forwards
 * it to http://localhost:3000/health. Because the browser only ever talks to
 * localhost:5173, no CORS setup is needed.
 */
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** Where /api requests are forwarded in development (override with VITE_API_PROXY_TARGET). */
const API_URL = process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // `@/components/ui/button` instead of long relative paths (used by shadcn/ui).
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    strictPort: true,
    // The browser calls `/api/*`; Vite forwards it to the API, so no CORS setup is needed.
    proxy: {
      '/api': {
        target: API_URL,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
