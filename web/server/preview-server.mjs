import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DIST_DIR = path.resolve(__dirname, '../dist');
const DEFAULT_PORT = Number(process.env.PORT || 4192);

const require = createRequire(import.meta.url);
const {
  handleHistory,
  handlePrediction,
  handleHealthz,
  serveDistAsset
} = require('../server.js');

export function createPreviewServer({
  distDir = DEFAULT_DIST_DIR,
  historyHandler = handleHistory,
  predictionHandler = handlePrediction
} = {}) {
  return http.createServer((req, res) => {
    const [pathname] = String(req.url || '/').split('?', 1);
    if (pathname === '/api/history') {
      historyHandler(req, res);
      return;
    }
    if (pathname === '/api/prediction') {
      predictionHandler(req, res);
      return;
    }
    if (pathname === '/healthz') {
      handleHealthz(req, res);
      return;
    }
    serveDistAsset(req, res, pathname, distDir);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const server = createPreviewServer();
  server.listen(DEFAULT_PORT, '127.0.0.1', () => {
    const address = server.address();
    console.log(
      `[ssq-web-3d-unified] self-contained preview listening on http://127.0.0.1:${address.port}`
    );
  });
}
