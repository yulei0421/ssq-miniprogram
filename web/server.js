const http = require('node:http');
const { readFile } = require('node:fs');
const { getLotteryConfig, cleanDate, normalizeBackList } = require('../utils/common');
const { computeBallStats } = require('../utils/analyzer');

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

const assets = new Map([
  ['/', ['text/html', 'index.html']],
  ['/app.js', ['text/javascript', 'app.js']],
  ['/style.css', ['text/css', 'style.css']]
]);

function handleHistory(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end();
  const split = req.url.indexOf('?');
  const search = new URLSearchParams(split < 0 ? '' : req.url.slice(split + 1));
  const params = Object.fromEntries(search);
  if (!validParams(params)) return res.writeHead(400).end();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(JSON.stringify(query(params.type, params)));
}

function serve(req, res, historyHandler = handleHistory) {
  const [path] = req.url.split('?', 1);
  if (path === '/api/history') return historyHandler(req, res);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end();
  const asset = assets.get(path);
  if (!asset) return res.writeHead(404).end();
  const [mime, file] = asset;
  readFile(__dirname + '/dist/' + file, (err, contents) => {
    if (err) return res.writeHead(err.code === 'ENOENT' ? 404 : 500).end();
    res.setHeader('Content-Type', mime + '; charset=utf-8');
    res.end(contents);
  });
}

function startServer(port, historyHandler) {
  return http.createServer((req, res) => serve(req, res, historyHandler)).listen(port, '127.0.0.1');
}

if (require.main === module) {
  const server = startServer(Number(process.env.PORT || 4173));
  server.once('listening', () => console.log('http://127.0.0.1:' + server.address().port));
}

module.exports = { query, decode, handleHistory, startServer };
