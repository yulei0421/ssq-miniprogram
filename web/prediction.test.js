const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');

const { startServer, predict } = require('./server');
const { buildPredictionPayload, parsePredictionParams } = require('./prediction.js');
const analyzer = require('../utils/analyzer');
const {
  padBall,
  normalizeBackList,
  cleanDate,
  getLotteryConfig,
  buildTicketKey,
  buildHistoryKeySet,
  calcTicketMetrics,
  formatTicketCopyText
} = require('../utils/common');
const historyFn = require('../api/history');
const predictionFn = require('../api/prediction');

const ROOT = path.resolve(__dirname, '..');

function decodeMiniprogramHistory(compactRows) {
  return compactRows.map(row => ({
    issue: String(row[0]),
    date: cleanDate(row[1]),
    front: String(row[2]).split(',').map(padBall),
    back: normalizeBackList(row[3])
  }));
}

const miniHistories = {
  ssq: decodeMiniprogramHistory(require('../data/ssq-history')),
  dlt: decodeMiniprogramHistory(require('../data/dlt-history'))
};

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withMockRandom(randomFn, fn) {
  const original = Math.random;
  Math.random = randomFn;
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

async function withMockRandomAsync(randomFn, fn) {
  const original = Math.random;
  Math.random = randomFn;
  try {
    return await fn();
  } finally {
    Math.random = original;
  }
}

function assertValidTicket(ticket, type) {
  const cfg = getLotteryConfig(type);
  assert.equal(ticket.lotteryType, type);
  assert.equal(ticket.front.length, cfg.frontCount);
  assert.equal(ticket.back.length, cfg.backCount);
  assert.equal(new Set(ticket.front).size, cfg.frontCount);
  assert.equal(new Set(ticket.back).size, cfg.backCount);

  for (let i = 0; i < ticket.front.length; i++) {
    assert.match(ticket.front[i], /^\d{2}$/);
    const n = Number(ticket.front[i]);
    assert.ok(n >= 1 && n <= cfg.frontMax);
    if (i > 0) assert.ok(n > Number(ticket.front[i - 1]));
  }
  for (let i = 0; i < ticket.back.length; i++) {
    assert.match(ticket.back[i], /^\d{2}$/);
    const n = Number(ticket.back[i]);
    assert.ok(n >= 1 && n <= cfg.backMax);
    if (i > 0) assert.ok(n > Number(ticket.back[i - 1]));
  }
  assert.deepEqual(ticket.metrics, calcTicketMetrics(ticket.front, type));
  assert.equal(ticket.copyText, formatTicketCopyText(ticket.front, ticket.back, type));
}

let server, base;
let previewServer, previewBase;

before(async () => {
  server = startServer(0);
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;

  previewServer = startServer(0, { history: historyFn, prediction: predictionFn });
  await once(previewServer, 'listening');
  previewBase = 'http://127.0.0.1:' + previewServer.address().port;
});

after(async () => {
  await Promise.all([
    new Promise((resolve, reject) => server.close(err => (err ? reject(err) : resolve()))),
    new Promise((resolve, reject) => previewServer.close(err => (err ? reject(err) : resolve())))
  ]);
});

async function fetchPrediction(params = {}, host = base) {
  const query = new URLSearchParams(params).toString();
  const res = await fetch(host + '/api/prediction' + (query ? '?' + query : ''));
  return res;
}

for (const type of ['ssq', 'dlt']) {
  const miniList = miniHistories[type];
  const cfg = getLotteryConfig(type);
  const historyKeys = buildHistoryKeySet(miniList);

  test(`${type} 确定性分析与走势与原小程序逐字段一致`, async () => {
    const expectedBack = analyzer.analyzeBackBalls(miniList, type);
    const expectedMarkov = analyzer.analyzeBackMarkov(miniList, type);
    const expectedFront = analyzer.analyzeFrontBalls(miniList, type);
    const expectedTrend = miniList.slice(0, 20).reverse();

    const res = await fetchPrediction({ type, mode: 'analysis' });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.match(res.headers.get('content-type'), /^application\/json/);

    const body = await res.json();
    assert.equal(body.type, type);
    assert.equal(body.mode, 'analysis');
    assert.equal(body.strategy, 'balanced');
    assert.deepEqual(body.lottery, cfg);
    assert.equal(body.prediction, null);
    assert.equal(body.random, null);
    assert.equal(body.meta.total, miniList.length);
    assert.equal(body.meta.totalIssues, miniList.length);
    assert.equal(body.meta.recentWindow, 50);
    assert.equal(body.meta.trendCount, 20);
    assert.deepEqual(body.meta.latest, miniList[0]);
    assert.equal(body.meta.earliest, miniList.at(-1).date);
    assert.equal(body.meta.earliestDate, miniList.at(-1).date);
    assert.deepEqual(body.analysis.back, expectedBack);
    assert.deepEqual(body.analysis.markov, expectedMarkov);
    assert.deepEqual(body.analysis.front, expectedFront);
    assert.deepEqual(body.analysis.recentDraws, miniList.slice(0, 20));
    assert.deepEqual(body.analysis.trend, { count: 20, rows: expectedTrend });
    assert.deepEqual(body, predict(type, { mode: 'analysis' }));
  });

  test(`${type} 固定随机序列下 3 种策略预测结果与原小程序完全一致`, async () => {
    for (const [idx, strategy] of ['balanced', 'hot', 'cold'].entries()) {
      const seed = (type === 'ssq' ? 1001 : 2001) + idx * 17;
      const miniTicket = withMockRandom(createSeededRandom(seed), () =>
        analyzer.predictBySimpleAlgorithm(miniList, strategy, type)
      );
      const expected = {
        ...miniTicket,
        copyText: formatTicketCopyText(miniTicket.front, miniTicket.back, type)
      };

      const body = await withMockRandomAsync(createSeededRandom(seed), async () => {
        const res = await fetchPrediction({ type, strategy, mode: 'predict' });
        assert.equal(res.status, 200);
        return res.json();
      });

      assert.equal(body.strategy, strategy);
      assert.equal(body.mode, 'predict');
      assert.equal(body.random, null);
      assert.equal(body.analysis, null);
      assert.deepEqual(body.prediction, expected);
      assertValidTicket(body.prediction, type);
      assert.equal(historyKeys.has(buildTicketKey(body.prediction.front, body.prediction.back)), false);
    }
  });

  test(`${type} 固定随机序列下历史排重随机选号与 mode=all 与原小程序完全一致`, async () => {
    const randomSeed = type === 'ssq' ? 3033 : 4044;
    const miniRandom = withMockRandom(createSeededRandom(randomSeed), () =>
      analyzer.generateFilteredRandomTicket(miniList, type)
    );
    const expectedRandom = {
      ...miniRandom,
      copyText: formatTicketCopyText(miniRandom.front, miniRandom.back, type)
    };

    const randomBody = await withMockRandomAsync(createSeededRandom(randomSeed), async () => {
      const res = await fetchPrediction({ type, mode: 'random' });
      assert.equal(res.status, 200);
      return res.json();
    });
    assert.equal(randomBody.prediction, null);
    assert.equal(randomBody.analysis, null);
    assert.deepEqual(randomBody.random, expectedRandom);
    assertValidTicket(randomBody.random, type);

    const allSeed = type === 'ssq' ? 5055 : 6066;
    const expectedPair = withMockRandom(createSeededRandom(allSeed), () => {
      const p = analyzer.predictBySimpleAlgorithm(miniList, 'balanced', type);
      const r = analyzer.generateFilteredRandomTicket(miniList, type);
      return {
        prediction: { ...p, copyText: formatTicketCopyText(p.front, p.back, type) },
        random: { ...r, copyText: formatTicketCopyText(r.front, r.back, type) }
      };
    });

    const allBody = await withMockRandomAsync(createSeededRandom(allSeed), async () => {
      const res = await fetchPrediction({ type });
      assert.equal(res.status, 200);
      return res.json();
    });
    assert.equal(allBody.mode, 'all');
    assert.equal(allBody.strategy, 'balanced');
    assert.deepEqual(allBody.prediction, expectedPair.prediction);
    assert.deepEqual(allBody.random, expectedPair.random);
    assert.ok(allBody.analysis.back && allBody.analysis.markov && allBody.analysis.front);
  });

  test(`${type} 历史排重遇到已开出组合时自动重试直到未重复`, () => {
    const existing = {
      issue: `${type}_dup_guard_1`,
      date: '2026-12-01',
      front: type === 'ssq' ? ['01', '02', '03', '04', '05', '06'] : ['01', '02', '03', '04', '05'],
      back: type === 'ssq' ? ['01'] : ['01', '02']
    };
    const toRand = (ball, max) => (ball - 1 + 0.1) / max;
    const seq = [
      // 第一次刻意生成与 existing 完全一致的组合
      ...existing.front.map(b => toRand(Number(b), cfg.frontMax)),
      ...existing.back.map(b => toRand(Number(b), cfg.backMax)),
      // 第二次生成未出现过的组合（最后一位后区 +1）
      ...existing.front.map(b => toRand(Number(b), cfg.frontMax)),
      ...existing.back.map((b, i) => toRand(Number(b) + (i === existing.back.length - 1 ? 1 : 0), cfg.backMax))
    ];
    let cursor = 0;
    const payload = withMockRandom(
      () => seq[cursor++] ?? 0.5,
      () => buildPredictionPayload([existing], { type, mode: 'random' })
    );
    assert.equal(payload.random.attempts, 2);
    assert.notEqual(
      buildTicketKey(payload.random.front, payload.random.back),
      buildTicketKey(existing.front, existing.back)
    );
    assertValidTicket(payload.random, type);
  });

  test(`${type} 边界用例：0 期、1 期、2 期（有/无转移命中）与 trendCount 截断`, () => {
    // 0 期空历史
    const empty = withMockRandom(createSeededRandom(7001), () =>
      buildPredictionPayload([], { type, strategy: 'balanced', mode: 'all', trendCount: 20 })
    );
    assert.equal(empty.meta.total, 0);
    assert.equal(empty.meta.totalIssues, 0);
    assert.equal(empty.meta.latest, null);
    assert.equal(empty.meta.earliest, '');
    assert.equal(empty.meta.earliestDate, '');
    assert.equal(empty.meta.trendCount, 0);
    assert.equal(empty.prediction, null);
    assertValidTicket(empty.random, type);
    assert.equal(empty.random.attempts, 1);
    assert.equal(empty.analysis.back, null);
    assert.deepEqual(empty.analysis.markov, {
      lastBack: '--',
      predicted: '--',
      transitions: 0,
      probability: '0.0',
      topCandidates: []
    });
    assert.deepEqual(empty.analysis.front, { hotList: [], coldList: [] });
    assert.deepEqual(empty.analysis.recentDraws, []);
    assert.deepEqual(empty.analysis.trend, { count: 0, rows: [] });

    // 1 期历史
    const oneDraw = [
      {
        issue: `${type}_edge_1`,
        date: '2026-01-01',
        front: type === 'ssq' ? ['01', '05', '12', '18', '24', '30'] : ['02', '08', '15', '22', '31'],
        back: type === 'ssq' ? ['08'] : ['03', '09']
      }
    ];
    const single = withMockRandom(createSeededRandom(7002), () =>
      buildPredictionPayload(oneDraw, { type, strategy: 'hot', mode: 'all', trendCount: 20 })
    );
    assert.equal(single.meta.totalIssues, 1);
    assert.equal(single.meta.trendCount, 1);
    assert.deepEqual(single.analysis.trend.rows, oneDraw);
    assert.equal(single.analysis.markov.predicted, '--');
    assert.equal(single.analysis.back.hotCount, 1);
    assertValidTicket(single.prediction, type);
    assertValidTicket(single.random, type);

    // 2 期历史：最新期后区在前一期未出现 -> 马尔可夫无转移记录
    const twoNoHit = [
      {
        issue: `${type}_edge_2b`,
        date: '2026-01-04',
        front: type === 'ssq' ? ['02', '06', '13', '19', '25', '31'] : ['03', '09', '16', '23', '32'],
        back: type === 'ssq' ? ['09'] : ['04', '10']
      },
      oneDraw[0]
    ];
    const noHitRes = buildPredictionPayload(twoNoHit, { type, mode: 'analysis', trendCount: 20 });
    assert.equal(noHitRes.analysis.markov.predicted, '--');
    assert.equal(noHitRes.analysis.markov.transitions, 0);
    assert.equal(noHitRes.analysis.markov.probability, '0.0');
    assert.deepEqual(noHitRes.analysis.markov.topCandidates, []);
    assert.deepEqual(noHitRes.analysis.trend.rows.map(r => r.issue), [oneDraw[0].issue, twoNoHit[0].issue]);

    // 3 期历史：最新期后区曾在最早一期出现 -> 精确命中转移目标
    const threeHit = [
      {
        issue: `${type}_edge_3c`,
        date: '2026-01-07',
        front: oneDraw[0].front,
        back: oneDraw[0].back
      },
      twoNoHit[0],
      oneDraw[0]
    ];
    const hitRes = buildPredictionPayload(threeHit, { type, mode: 'analysis', trendCount: 2 });
    assert.equal(hitRes.analysis.trend.count, 2);
    assert.deepEqual(hitRes.analysis.trend.rows.map(r => r.issue), [twoNoHit[0].issue, threeHit[0].issue]);
    assert.equal(hitRes.analysis.markov.predicted, twoNoHit[0].back.join(' '));
    assert.equal(hitRes.analysis.markov.probability, type === 'ssq' ? '100.0' : '50.0');

    // 形态过滤兜底：恒返回 0 强制每次抽最小前区（和值远低于 sumRange[0]），
    // 验证第 81 次放宽形态限制后仍与原小程序一致退出且不重复历史
    const miniFallback = withMockRandom(
      () => 0,
      () => analyzer.predictBySimpleAlgorithm(twoNoHit, 'cold', type)
    );
    const webFallback = withMockRandom(
      () => 0,
      () => buildPredictionPayload(twoNoHit, { type, strategy: 'cold', mode: 'predict' })
    );
    assert.deepEqual(webFallback.prediction, {
      ...miniFallback,
      copyText: formatTicketCopyText(miniFallback.front, miniFallback.back, type)
    });
    assert.ok(webFallback.prediction.metrics.sum < cfg.sumRange[0]);
    assert.equal(webFallback.prediction.strategyName, '冷号回补策略');
    assert.ok(webFallback.prediction.strategyDesc.includes(cfg.name));
  });

  test(`${type} HTTP trendCount 边界（1 与 100）`, async () => {
    const r1 = await fetchPrediction({ type, mode: 'analysis', trendCount: '1' });
    assert.equal(r1.status, 200);
    const b1 = await r1.json();
    assert.equal(b1.analysis.trend.count, 1);
    assert.deepEqual(b1.analysis.trend.rows, [miniList[0]]);

    const r100 = await fetchPrediction({ type, mode: 'analysis', trendCount: '100' });
    assert.equal(r100.status, 200);
    const b100 = await r100.json();
    assert.equal(b100.analysis.trend.count, 100);
    assert.deepEqual(b100.analysis.trend.rows[0], miniList[99]);
    assert.deepEqual(b100.analysis.trend.rows.at(-1), miniList[0]);
  });
}

test('HTTP 参数校验：拒绝缺失或非法 type/strategy/mode/trendCount 与非 GET 方法', async () => {
  const invalidQueries = [
    '',
    '?type=',
    '?type=unknown',
    '?type=constructor',
    '?type=__proto__',
    '?type=ssq&strategy=',
    '?type=ssq&strategy=random',
    '?type=ssq&strategy=HOT',
    '?type=ssq&strategy=__proto__',
    '?type=dlt&mode=',
    '?type=dlt&mode=unknown',
    '?type=dlt&mode=toString',
    '?type=ssq&trendCount=',
    '?type=ssq&trendCount=0',
    '?type=ssq&trendCount=-5',
    '?type=ssq&trendCount=101',
    '?type=ssq&trendCount=1.5',
    '?type=ssq&trendCount=NaN',
    '?type=ssq&trendCount=1e2',
    '?type=ssq&trendCount=abc'
  ];

  for (const query of invalidQueries) {
    const res = await fetch(base + '/api/prediction' + query);
    assert.equal(res.status, 400, query);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(res.headers.get('content-type'), /^application\/json/);
    const body = await res.json();
    assert.equal(typeof body.error, 'string');
    assert.ok(body.error.length > 0, query);
  }

  for (const method of ['POST', 'PUT', 'DELETE']) {
    const res = await fetch(base + '/api/prediction?type=ssq', { method });
    assert.equal(res.status, 405, method);
    assert.equal(res.headers.get('allow'), 'GET');
    assert.equal(await res.text(), '');
  }

  assert.equal(parsePredictionParams({ type: 'ssq' }).ok, true);
  assert.equal(parsePredictionParams({ type: 'ssq', trendCount: 20 }).ok, true);
});

test('Vercel 函数入口联调（api/prediction.js 与 api/history.js）及打包依赖验证', async () => {
  for (const type of ['ssq', 'dlt']) {
    const [directRes, fnRes, histRes] = await Promise.all([
      fetchPrediction({ type, mode: 'analysis' }, base),
      fetchPrediction({ type, mode: 'analysis' }, previewBase),
      fetch(previewBase + '/api/history?type=' + type)
    ]);
    assert.equal(directRes.status, 200);
    assert.equal(fnRes.status, 200);
    assert.equal(histRes.status, 200);
    assert.deepEqual(await fnRes.json(), await directRes.json());
    const histBody = await histRes.json();
    assert.equal(histBody.total, miniHistories[type].length);
  }

  // 校验 vercel.json 函数打包配置和所有声明文件存在性
  const vercelConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  for (const fnPath of ['api/history.js', 'api/prediction.js']) {
    assert.ok(fs.existsSync(path.join(ROOT, fnPath)), `缺少函数入口: ${fnPath}`);
    const fnSpec = vercelConfig.functions && vercelConfig.functions[fnPath];
    assert.ok(fnSpec && typeof fnSpec.includeFiles === 'string', `vercel.json 缺少 ${fnPath} 配置`);
    const files = fnSpec.includeFiles.replace(/^\{|\}$/g, '').split(',').map(s => s.trim());
    for (const rel of files) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `vercel.json 声明文件不存在: ${rel}`);
    }
    for (const mustHave of [
      'data/ssq-history.js',
      'data/dlt-history.js',
      'utils/common.js',
      'utils/analyzer.js',
      'web/server.js',
      'web/prediction.js'
    ]) {
      assert.ok(files.includes(mustHave), `${fnPath} 的 includeFiles 缺少 ${mustHave}`);
    }
  }

  // 校验微信小程序打包配置仍排除 api、web、vercel.json
  const projectConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'project.config.json'), 'utf8'));
  const ignored = new Set((projectConfig.packOptions?.ignore || []).map(item => item.value));
  for (const entry of ['api', 'web', 'vercel.json']) {
    assert.ok(ignored.has(entry), `project.config.json 应忽略 ${entry}`);
  }
});
