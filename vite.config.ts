import { defineConfig } from 'vite';

export default defineConfig({
  // No plugins — CSS framework build plugins (Tailwind etc.) break in even-dev
  build: {
    outDir: 'dist',
  },
  server: {
    // host: true is set via --host flag in "dev" script
    port: 5173,
  },
});
