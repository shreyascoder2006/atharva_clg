import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
import type { Plugin } from 'vite';

import { collabMiddleware, createCollabHub } from './server/collab';
import { extractBookingMiddleware } from './server/extractBooking';
import { maerskMiddleware } from './server/maersk';
import { parseRequirementMiddleware } from './server/parseRequirement';

/**
 * The app's small server, on the dev and preview servers:
 * POST /api/parse-requirement and POST /api/extract-booking (the Claude key never reaches
 * the browser), GET /api/maersk/sailings (the Maersk key stays here too) and
 * /api/collab/* (the shared workspace every company's window talks to).
 */
function autopilotApi(): Plugin {
  // One shared workspace per server process.
  const hub = createCollabHub();
  return {
    name: 'autopilot-api',
    configureServer(server) {
      server.middlewares.use(parseRequirementMiddleware());
      server.middlewares.use(extractBookingMiddleware());
      server.middlewares.use(maerskMiddleware());
      server.middlewares.use(collabMiddleware(hub));
    },
    configurePreviewServer(server) {
      server.middlewares.use(parseRequirementMiddleware());
      server.middlewares.use(extractBookingMiddleware());
      server.middlewares.use(maerskMiddleware());
      server.middlewares.use(collabMiddleware(hub));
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
