import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
import type { Plugin } from 'vite';

import { parseRequirementMiddleware } from './server/parseRequirement';

/** POST /api/parse-requirement on the dev and preview servers. The Claude key never reaches the browser. */
function autopilotApi(): Plugin {
  return {
    name: 'autopilot-api',
    configureServer(server) {
      server.middlewares.use(parseRequirementMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(parseRequirementMiddleware());
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), autopilotApi()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: { port: 5173 },
  build: {
    rollupOptions: {
      output: {
        // Vendors change far less often than the app, so they get their own long-lived
        // chunks: three.js core, the React Three ecosystem, and the animation library.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/three\//.test(id)) return 'three';
          if (/@react-three|three-stdlib|camera-controls|troika|meshline/.test(id)) return 'r3f';
          if (/node_modules\/(motion|framer-motion|motion-dom|motion-utils)\//.test(id)) return 'motion';
          return 'vendor';
        },
      },
    },
    // three.js core alone is ~700 kB minified (~180 kB gzip) and cannot be split further.
    chunkSizeWarningLimit: 800,
  },
});
