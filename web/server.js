const http = require('node:http');
const { readFile, stat } = require('node:fs');
const path = require('node:path');
const { getLotteryConfig, cleanDate, normalizeBackList } = require('../utils/common');
const { computeBallStats } = require('../utils/analyzer');
const { parsePredictionParams, buildPredictionPayload } = require('./prediction.js');

const DEFAULT_DIST_DIR = path.resolve(__dirname, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8'
};

function decode(rows, type) {
  const config = getLotteryConfig(type);
  function numbers(value, max) {
    const valid = normalizeBackList(value).filter(n => /^\d{2}$/.test(n) && n > 0 && n <= max);
    return [...new Set(valid)];
  }
  return rows.map(([issue, date, front, back]) => ({
    issue: String(issue ?? ''),
    date: cleanDate(date),
    front: numbers(front, config.frontMax),
    back: numbers(back, config.backMax)
  })).sort((a, b) => b.date.localeCompare(a.date));
}

const histories = {
  ssq: decode(require('../data/ssq-history'), 'ssq'),
  dlt: decode(require('../data/dlt-history'), 'dlt')
};

function query(type, { issue = '', start = '', end = '', page = 1 } = {}) {
  const history = histories[type];
  const config = getLotteryConfig(type);
  const prefix = issue.trim();
  const matches = history.filter(row =>
    row.issue.startsWith(prefix) &&
    (!start || row.date >= start) &&
    (!end || (row.date && row.date <= end))
  );
  const size = 8;
  const pages = Math.ceil(matches.length / size);
  const current = Math.min(pages, Math.max(1, Math.floor(Number(page)) || 1));
  const stats = {};
  for (const zone of ['front', 'back']) {
    const { items } = computeBallStats(matches, zone, type);
    stats[zone] = {
      label: config[zone + 'Label'],
      count: config[zone + 'Count'],
      frequencies: items.map(item => item.count)
    };
  }
  return {
    latest: history.find(row => row.date),
    earliest: history.findLast(row => row.date)?.date,
    total: history.length,
    matched: matches.length,
    page: current,
    pages,
    rows: matches.slice((current - 1) * size, current * size),
    stats
  };
}

function validDate(value) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // Date 会把 2 月 30 日等日期滚入下个月，需按 UTC 转回字符串核对。
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validParams({ type, issue = '', start, end, page = '1' }) {
  return Object.hasOwn(histories, type) &&
    /^\d*$/.test(issue.trim()) &&
    validDate(start) && validDate(end) && (!start || !end || start <= end) &&
    /^\d+$/.test(page) && Number.isSafeInteger(Number(page)) && Number(page) > 0;
}

function readQueryParams(url) {
  const raw = String(url || '');
  const split = raw.indexOf('?');
  const search = new URLSearchParams(split < 0 ? '' : raw.slice(split + 1));
  return Object.fromEntries(search);
}

function predict(type, { strategy = 'balanced', mode = 'all', trendCount = 20 } = {}) {
  return buildPredictionPayload(histories[type], { type, strategy, mode, trendCount });
}

function handleHistory(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end();
  const params = readQueryParams(req.url);
  if (!validParams(params)) return res.writeHead(400).end();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(JSON.stringify(query(params.type, params)));
}

function handlePrediction(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end();
  const params = readQueryParams(req.url);
  const parsed = parsePredictionParams(params);
  if (!parsed.ok) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ error: parsed.error }));
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(JSON.stringify(predict(parsed.value.type, parsed.value)));
}

function handleHealthz(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
  }
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  if (req.method === 'HEAD') return res.end();
  return res.end(JSON.stringify({
    ok: true,
    mode: 'self-contained',
    totals: { ssq: histories.ssq.length, dlt: histories.dlt.length },
    endpoints: ['/api/history', '/api/prediction']
  }));
}

function resolveHandlers(handlers) {
  if (typeof handlers === 'function') {
    return { history: handlers, prediction: handlePrediction };
  }
  return {
    history: (handlers && handlers.history) || handleHistory,
    prediction: (handlers && handlers.prediction) || handlePrediction
  };
}

function serveDistAsset(req, res, pathname, distDir = DEFAULT_DIST_DIR) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return res.writeHead(400).end();
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const resolvedDist = path.resolve(distDir);
  const targetFile = path.resolve(resolvedDist, relativePath);

  if (targetFile !== resolvedDist && !targetFile.startsWith(resolvedDist + path.sep)) {
    return res.writeHead(403).end();
  }

  stat(targetFile, (statErr, info) => {
    if (statErr || !info.isFile()) {
      return res.writeHead(404).end();
    }
    readFile(targetFile, (readErr, contents) => {
      if (readErr) return res.writeHead(readErr.code === 'ENOENT' ? 404 : 500).end();
      const ext = path.extname(targetFile).toLowerCase();
      const isHashedAsset = targetFile.includes(`${path.sep}assets${path.sep}`);
      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      res.setHeader('Cache-Control', isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-store');
      res.writeHead(200);
      if (req.method === 'HEAD') return res.end();
      return res.end(contents);
    });
  });
  return undefined;
}

function serve(req, res, handlers = handleHistory, options = {}) {
  const { history, prediction } = resolveHandlers(handlers);
  const [pathname] = String(req.url || '/').split('?', 1);
  if (pathname === '/api/history') return history(req, res);
  if (pathname === '/api/prediction') return prediction(req, res);
  if (pathname === '/healthz') return handleHealthz(req, res);
  return serveDistAsset(req, res, pathname, options.distDir || DEFAULT_DIST_DIR);
}

function startServer(port, handlers, options) {
  return http.createServer((req, res) => serve(req, res, handlers, options)).listen(port, '127.0.0.1');
}

if (require.main === module) {
  const server = startServer(Number(process.env.PORT || 4192));
  server.once('listening', () => console.log('http://127.0.0.1:' + server.address().port));
}

module.exports = {
  query,
  predict,
  decode,
  handleHistory,
  handlePrediction,
  handleHealthz,
  serveDistAsset,
  startServer
};
