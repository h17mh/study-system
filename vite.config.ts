import { getRequestListener } from '@hono/node-server';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { createApp } from './server/app.ts';
import { dataDir, localHosts } from './server/config.ts';
import { createStorage } from './server/storage.ts';
import { createSummaries } from './server/summaries.ts';

/** `npm run dev` serves the same API as the real server. */
function api(): Plugin {
  return {
    name: 'study-api',
    configureServer(server) {
      const app = createApp({
        storage: createStorage(dataDir(process.cwd())),
        summaries: createSummaries(dataDir(process.cwd())),
        hosts: () => {
          const address = server.httpServer?.address();
          return typeof address === 'object' && address ? localHosts(address.port) : [];
        },
      });
      const listener = getRequestListener(app.fetch);
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/')) void listener(req, res);
        else next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), api()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    watch: { ignored: ['**/data/**'] },
    fs: { deny: ['.env', '.env.*', '**/data/**'] },
  },
});
