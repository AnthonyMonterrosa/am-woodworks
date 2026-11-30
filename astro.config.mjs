import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  integrations: [react()],
  output: 'static',
  site: process.env.PUBLIC_SITE_URL || 'http://localhost:4321',
  vite: {
    server: {
      // In local dev, the API runs in Docker Compose at localhost:8080.
      proxy: {
        '/api': 'http://127.0.0.1:8080',
        '/hubs': { target: 'http://127.0.0.1:8080', ws: true },
      },
    },
  },
});
