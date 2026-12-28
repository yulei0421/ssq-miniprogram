const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { decode, query, startServer } = require('./server');

const games = {
  ssq: {
    front: ['红球', 33, 6], back: ['蓝球', 16, 1],
    prefix: '2026', issues: ['2026002', '2026001', '2025151']
  },
  dlt: {
    front: ['前区', 35, 5], back: ['后区', 12, 2],
    prefix: '26', issues: ['26001', '25150']
  }
};

let server, base;
before(async () => {
  server = startServer(0);
  await once(server, 'listening');
  const { address, port } = server.address();
  assert.equal(address, '127.0.0.1');
  base = 'http://' + address + ':' + port;
});

after(async () => {
  await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  assert.equal(server.listening, false);
});

async function history(type, filters = {}) {
  const params = new URLSearchParams({ type, ...filters });
  const response = await fetch(base + '/api/history?' + params);
  assert.equal(response.status, 200, params.toString());
  assert.match(response.headers.get('content-type'), /^application\/json/);
  return response.json();
}

function checkStats(type, stats, data) {
  for (const [zone, column] of [['front', 2], ['back', 3]]) {
    const [label, max, count] = games[type][zone];
    const frequencies = Array(max).fill(0);
    for (const row of data) {
      for (const ball of row[column].split(',')) frequencies[Number(ball) - 1]++;
    }
    assert.deepEqual(stats[zone], { label, count, frequencies });
    assert.equal(frequencies.reduce((a, b) => a + b, 0), data.length * count);
  }
}

for (const [type, { prefix, issues }] of Object.entries(games)) {
  const data = require('../data/' + type + '-history');
  test(type + ' 解码保留期号开头的零，号码仍为两位字符串', () => {
    const issue = type === 'ssq' ? '0012001' : '01001';
    const [row] = decode([[issue, '2026-01-01', '1,01,001,9', '2']], type);
    assert.equal(row.issue, issue);
    assert.deepEqual(row.front, ['01', '09']);
    assert.deepEqual(row.back, ['02']);
  });

  test(type + ' HTTP 首末期、分页与全量分区频次', async () => {
    const first = await history(type);
    const last = await history(type, { page: first.pages + 1 });
    assert.equal(first.total, data.length);
    assert.equal(first.matched, data.length);
    assert.equal(first.pages, Math.ceil(data.length / 8));
    assert.equal(first.page, 1);
    assert.equal(first.rows.length, 8);
    assert.deepEqual(first.rows[0], first.latest);
    assert.equal(first.latest.issue, data[0][0]);
    assert.equal(first.latest.date, data[0][1]);
    assert.equal(first.earliest, data.at(-1)[1]);
    assert.equal(last.page, first.pages);
    assert.equal(last.rows.at(-1).issue, data.at(-1)[0]);
    assert.equal(last.rows.at(-1).date, data.at(-1)[1]);
    assert.deepEqual(first.stats, last.stats);
    checkStats(type, first.stats, data);
  });

  test(type + ' HTTP 跨年含边界，期号前缀和日期取交集', async () => {
    const dates = { start: '2025-12-30', end: '2026-01-04' };
    const window = await history(type, dates);
    assert.deepEqual(window.rows.map(row => row.issue), issues);
    const filtered = await history(type, { ...dates, issue: prefix });
    assert.deepEqual(filtered.rows, window.rows.slice(0, -1));
    const row = filtered.rows.at(-1);
    const single = await history(type, { issue: row.issue, start: row.date, end: row.date });
    assert.deepEqual(single.rows, [row]);
    checkStats(type, single.stats, data.filter(r => r[0] === row.issue));
    assert.equal((await history(type, { issue: '0' + row.issue })).matched, 0);
    assert.equal((await history(type, { start: data[0][1] })).matched, 1);
    assert.equal((await history(type, { end: data.at(-1)[1] })).matched, 1);
  });

  test(type + ' HTTP 分区频次覆盖筛选后的所有页', async () => {
    const result = await history(type, { issue: prefix, start: '2025-12-01', end: '2026-01-31', page: 2 });
    const expected = data.filter(r => r[1].startsWith('2026-01-'));
    assert.ok(expected.length > 8);
    assert.equal(result.matched, expected.length);
    assert.deepEqual(result.rows.map(r => r.issue), expected.slice(8, 16).map(r => r[0]));
    checkStats(type, result.stats, expected);
  });

  test(type + ' HTTP 无交集时页码、记录和频次归零，保留收录范围', async () => {
    const result = await history(type, { issue: prefix, end: '2025-12-31', page: 2 });
    assert.equal(result.total, data.length);
    assert.equal(result.latest.issue, data[0][0]);
    assert.equal(result.earliest, data.at(-1)[1]);
    assert.deepEqual([result.matched, result.page, result.pages], [0, 0, 0]);
    assert.deepEqual(result.rows, []);
    checkStats(type, result.stats, []);
  });

  test(type + ' HTTP 非法筛选返回 400，接受有效闰日', async () => {
    for (const filter of [
      'start=2025-02-29', 'end=2026-04-31', 'end=2026-13-01', 'start=2026-1-01',
      'start=2026-01-01&end=2025-12-31', 'issue=abc', 'issue=2.1',
      'page=', 'page=0', 'page=-1', 'page=1.2', 'page=NaN', 'page=1e2', 'page=9007199254740992'
    ]) {
      const res = await fetch(base + '/api/history?type=' + type + '&' + filter);
      assert.equal(res.status, 400, filter);
      assert.equal(await res.text(), '');
    }
    const leap = await history(type, { start: '2024-02-29', end: '2024-02-29' });
    assert.equal(leap.matched, type === 'ssq' ? 1 : 0);
  });
}

test('HTTP 拒绝缺失或非法彩种、非 GET 方法与非白名单文件', async () => {
  for (const type of ['', '?type=unknown', '?type=constructor', '?type=__proto__']) {
    const response = await fetch(base + '/api/history' + type);
    assert.equal(response.status, 400);
    assert.equal(await response.text(), '');
  }
  const post = await fetch(base + '/api/history?type=dlt', { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET');
  for (const path of ['/server.js', '/package.json', '/data/ssq-history.js', '/.git/config', '/dist/app.js']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 404, path);
    assert.equal(await response.text(), '');
  }
});

test('日期包含两端，跨年按日期排序，大乐透后区两球分别计数', () => {
  const dates = { start: '2025-12-30', end: '2026-01-04' };
  const result = query('ssq', dates);
  assert.deepEqual(result.rows.map(row => row.issue), ['2026002', '2026001', '2025151']);
  const filtered = query('dlt', { ...dates, issue: '26001' });
  assert.equal(filtered.matched, 1);
  assert.deepEqual(filtered.rows[0].back, ['02', '08']);
  assert.equal(filtered.stats.back.frequencies[1], 1);
  assert.equal(filtered.stats.back.frequencies[7], 1);
});

test('没有匹配记录时清空列表和频次', () => {
  const result = query('ssq', { issue: '0000000' });
  assert.equal(result.pages, 0);
  assert.deepEqual(result.rows, []);
  assert.ok(result.stats.front.frequencies.every(count => count === 0));
  assert.ok(result.stats.back.frequencies.every(count => count === 0));
});

test('缺失字段不补造号码，忽略重复和越界值', () => {
  const rows = decode([['01001', null, '1,01,0,36,12'], []], 'dlt');
  assert.deepEqual(rows[0], { issue: '01001', date: '', front: ['01', '12'], back: [] });
  assert.deepEqual(rows[1], { issue: '', date: '', front: [], back: [] });
});
