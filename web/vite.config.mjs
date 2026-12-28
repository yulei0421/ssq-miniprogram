import { createRequire } from 'node:module';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const require = createRequire(import.meta.url);

function localLotteryApiPlugin() {
  return {
    name: 'local-lottery-api',
    configureServer(server) {
      const { handleHistory, handlePrediction } = require('./server.js');
      server.middlewares.use((req, res, next) => {
        const [pathname] = String(req.url || '/').split('?', 1);
        if (pathname === '/api/history') return handleHistory(req, res);
        if (pathname === '/api/prediction') return handlePrediction(req, res);
        if (pathname === '/healthz') {
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          res.end(JSON.stringify({ ok: true, mode: 'vite-dev-self-contained' }));
          return undefined;
        }
        return next();
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), localLotteryApiPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5192
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          react: ['react', 'react-dom']
        }
      }
    }
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.js'],
    include: ['src/__tests__/**/*.{test,spec}.{js,jsx,mjs}']
  }
});
