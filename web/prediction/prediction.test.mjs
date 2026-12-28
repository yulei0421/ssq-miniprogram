import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  COMPLIANCE_DISCLAIMER,
  buildTicketKey,
  calcTicketMetrics,
  createPlaceholderSlots,
  formatTicketCopyText,
  normalizeBallList
} from './constants.mjs';

import {
  INITIAL_PREDICTION_STATE,
  buildPredictionUrl,
  classifyPredictionError,
  fetchPrediction,
  fetchRecentDrawsFromHistory,
  mergePredictionData,
  normalizePredictionPayload,
  normalizeTicket,
  predictionReducer
} from './adapter.mjs';

import {
  DEFAULT_PREFERENCES,
  MAX_SAVED_TICKETS,
  addSavedTicket,
  clearSavedTickets,
  createStorageAdapter,
  loadPreferences,
  loadSavedTickets,
  removeSavedTicket,
  savePreferences
} from './storage.mjs';

function createMemoryBackend() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    }
  };
}

test('双色球与大乐透号码标准化、形态计算及复制文本准确无误', () => {
  assert.deepEqual(normalizeBallList(['3', '01', '3', '99', '0', '12'], 33), ['01', '03', '12']);
  assert.deepEqual(normalizeBallList('5, 02, 12', 12), ['02', '05', '12']);

  const ssqMetrics = calcTicketMetrics(['02', '05', '12', '18', '24', '33'], 'ssq');
  assert.equal(ssqMetrics.sum, 94);
  assert.equal(ssqMetrics.oddEvenText, '2:4');
  assert.equal(ssqMetrics.bigSmallText, '3:3');
  assert.equal(ssqMetrics.zoneText, '2:2:2');
  assert.equal(ssqMetrics.span, 31);

  const dltMetrics = calcTicketMetrics(['01', '02', '15', '25', '35'], 'dlt');
  assert.equal(dltMetrics.sum, 78);
  assert.equal(dltMetrics.oddEvenText, '4:1');
  assert.equal(dltMetrics.bigSmallText, '2:3');
  assert.equal(dltMetrics.zoneText, '2:1:2');
  assert.equal(dltMetrics.serialCount, 1);

  assert.equal(
    formatTicketCopyText(['01', '05', '12', '19', '25', '31'], ['07'], 'ssq'),
    '【双色球】红球：01 05 12 19 25 31 | 蓝球：07'
  );
  assert.equal(
    formatTicketCopyText(['03', '11', '18', '26', '34'], ['04', '10'], 'dlt'),
    '【超级大乐透】前区：03 11 18 26 34 | 后区：04 10'
  );

  assert.equal(createPlaceholderSlots('ssq').front.length, 6);
  assert.equal(createPlaceholderSlots('ssq').back.length, 1);
  assert.equal(createPlaceholderSlots('dlt').front.length, 5);
  assert.equal(createPlaceholderSlots('dlt').back.length, 2);
});

test('预测接口 URL 严格遵循约定且错误分类清晰', () => {
  assert.equal(buildPredictionUrl('ssq'), '/api/prediction?type=ssq');
  assert.equal(buildPredictionUrl('dlt'), '/api/prediction?type=dlt');
  assert.equal(
    buildPredictionUrl('ssq', { includeStrategy: true, strategy: 'hot' }),
    '/api/prediction?type=ssq&strategy=hot'
  );
  assert.equal(
    buildPredictionUrl('dlt', { includeStrategy: true, strategy: 'cold', mode: 'predict' }),
    '/api/prediction?type=dlt&strategy=cold&mode=predict'
  );
  assert.equal(
    buildPredictionUrl('dlt', { mode: 'analysis', trendCount: 30 }),
    '/api/prediction?type=dlt&mode=analysis&trendCount=30'
  );

  const notReady = classifyPredictionError({ status: 404 });
  assert.equal(notReady.kind, 'not_ready');
  assert.match(notReady.message, /404/);

  const timeout = classifyPredictionError({ code: 'TIMEOUT' });
  assert.equal(timeout.kind, 'timeout');

  const serverErr = classifyPredictionError({ status: 503 });
  assert.equal(serverErr.kind, 'server');
});

test('标准化适配器支持多策略与完整分析结构，且绝不编造缺失或越界号码', () => {
  // 缺失或非法号码返回 null，不补造
  assert.equal(normalizeTicket({ front: ['01', '02'], back: ['03'] }, 'ssq'), null);
  assert.equal(normalizeTicket({ front: ['01', '02', '03', '04', '05', '99'], back: ['03'] }, 'ssq'), null);
  assert.equal(normalizeTicket(null, 'dlt'), null);

  const emptyNormalized = normalizePredictionPayload({}, 'ssq');
  assert.equal(emptyNormalized.hasAnyPredictionData, false);
  assert.equal(emptyNormalized.randomTicket, null);
  assert.equal(emptyNormalized.activePrediction, null);
  assert.equal(emptyNormalized.backAnalysis, null);

  // 测试仅用于验证适配层的模拟响应数据
  const samplePayload = {
    type: 'ssq',
    total: 2101,
    latest: { issue: '2026143', date: '2026-12-13', front: ['02', '08', '15', '21', '26', '30'], back: ['09'] },
    randomTicket: {
      front: ['01', '07', '14', '19', '27', '32'],
      back: ['06']
    },
    predictions: {
      balanced: {
        strategy: 'balanced',
        strategyName: '均衡加权算法',
        strategyDesc: '综合频次与遗漏统计',
        front: ['03', '10', '16', '22', '28', '31'],
        back: ['11']
      },
      hot: {
        strategy: 'hot',
        front: ['04', '09', '13', '18', '24', '33'],
        back: ['05']
      }
    },
    backAnalysis: {
      hotBall: '06',
      hotCount: 158,
      coldBall: '14',
      coldOmit: 31,
      recommendedBall: '11',
      recommendedScore: '81.5',
      reason: '频次与遗漏处于统计平衡区间',
      highOmitLine: 15,
      gridList: [
        { ball: 1, label: '01', count: 120, omit: 4, widthPct: 76, isHighOmit: false },
        { ball: 14, label: '14', count: 112, omit: 31, widthPct: 71, isHighOmit: true }
      ]
    },
    markov: {
      lastBack: '09',
      predicted: '11',
      probability: '14.2',
      topCandidates: [
        { ball: 11, label: '11', prob: '14.2' },
        { ball: 6, label: '06', prob: '11.5' }
      ]
    },
    frontAnalysis: {
      hotList: [{ ball: 14, label: '14', recentCount: 14, count: 400, omit: 1 }],
      coldList: [{ ball: 29, label: '29', recentCount: 2, count: 360, omit: 18 }]
    }
  };

  const normalized = normalizePredictionPayload(samplePayload, 'ssq', 'balanced');
  assert.equal(normalized.hasAnyPredictionData, true);
  assert.equal(normalized.randomTicket.metrics.sum, 100);
  assert.equal(normalized.activePrediction.strategy, 'balanced');
  assert.deepEqual(normalized.availableStrategies, ['balanced', 'hot']);
  assert.equal(normalized.backAnalysis.gridList.length, 2);
  assert.equal(normalized.markov.topCandidates.length, 2);
  assert.equal(normalized.frontAnalysis.hotList[0].label, '14');

  // 合并增量冷号策略响应，不覆盖已有模块
  const coldIncoming = normalizePredictionPayload({
    type: 'ssq',
    prediction: {
      strategy: 'cold',
      front: ['02', '08', '17', '23', '29', '30'],
      back: ['14']
    }
  }, 'ssq', 'cold');
  const merged = mergePredictionData(normalized, coldIncoming, 'cold');
  assert.deepEqual(merged.availableStrategies, ['balanced', 'hot', 'cold']);
  assert.equal(merged.activePrediction.strategy, 'cold');
  assert.deepEqual(merged.randomTicket.front, normalized.randomTicket.front);
  assert.equal(merged.backAnalysis.hotBall, '06');
});

test('fetchPrediction 正确处理 404 未就绪、非法 JSON 与超时状态', async () => {
  await assert.rejects(
    () => fetchPrediction('ssq', {
      fetchImpl: async () => ({ ok: false, status: 404 })
    }),
    (err) => err.kind === 'not_ready' && err.status === 404
  );

  await assert.rejects(
    () => fetchPrediction('dlt', {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => { throw new SyntaxError('bad json'); }
      })
    }),
    (err) => err.kind === 'invalid_payload'
  );

  await assert.rejects(
    () => fetchPrediction('ssq', {
      timeoutMs: 25,
      fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })
    }),
    (err) => err.kind === 'timeout'
  );
});

test('fetchRecentDrawsFromHistory 合并多页真实历史开奖并按期号去重', async () => {
  const pages = {
    1: {
      pages: 3,
      rows: Array.from({ length: 8 }, (_, i) => ({
        issue: String(2026020 - i),
        date: `2026-12-${String(20 - i).padStart(2, '0')}`,
        front: ['01', '02', '03', '04', '05', '06'],
        back: ['07']
      }))
    },
    2: {
      pages: 3,
      rows: Array.from({ length: 8 }, (_, i) => ({
        issue: String(2026012 - i),
        date: `2026-11-${String(20 - i).padStart(2, '0')}`,
        front: ['02', '03', '04', '05', '06', '07'],
        back: ['08']
      }))
    },
    3: {
      pages: 3,
      rows: Array.from({ length: 8 }, (_, i) => ({
        issue: String(2026004 - i),
        date: `2026-10-${String(20 - i).padStart(2, '0')}`,
        front: ['03', '04', '05', '06', '07', '08'],
        back: ['09']
      }))
    }
  };

  const draws = await fetchRecentDrawsFromHistory('ssq', {
    count: 20,
    fetchImpl: async (url) => {
      const page = Number(new URL(url, 'http://localhost').searchParams.get('page'));
      return { ok: true, status: 200, json: async () => pages[page] };
    }
  });

  assert.equal(draws.length, 20);
  assert.equal(draws[0].issue, '2026020');
  assert.equal(draws.at(-1).issue, '2026001');
});

test('predictionReducer 完整覆盖加载、就绪、空态、刷新与错误流转', () => {
  let state = predictionReducer(INITIAL_PREDICTION_STATE, { type: 'REQUEST_START' });
  assert.equal(state.status, 'loading');
  assert.equal(state.refreshing, false);

  const emptyPayload = normalizePredictionPayload({}, 'ssq');
  state = predictionReducer(state, { type: 'REQUEST_SUCCESS', payload: emptyPayload });
  assert.equal(state.status, 'empty');

  const readyPayload = normalizePredictionPayload({
    type: 'ssq',
    randomTicket: { front: ['01', '05', '11', '18', '24', '33'], back: ['08'] }
  }, 'ssq');
  state = predictionReducer(state, { type: 'REQUEST_SUCCESS', payload: readyPayload });
  assert.equal(state.status, 'ready');
  assert.ok(state.data.randomTicket);

  state = predictionReducer(state, { type: 'REQUEST_START' });
  assert.equal(state.status, 'ready');
  assert.equal(state.refreshing, true);

  state = predictionReducer(state, { type: 'REQUEST_ERROR', error: { status: 404 } });
  assert.equal(state.status, 'error');
  assert.equal(state.error.kind, 'not_ready');
  assert.equal(state.refreshing, false);

  state = predictionReducer(state, { type: 'RESET' });
  assert.deepEqual(state, INITIAL_PREDICTION_STATE);
});

test('本地偏好与选号篮持久化支持去重、双彩种隔离、容量上限与损坏容错', () => {
  const backend = createMemoryBackend();
  const storage = createStorageAdapter(backend);

  // 损坏 JSON 安全降级
  backend.setItem('lottery_web_v1:preferences', '{broken-json');
  assert.deepEqual(loadPreferences(storage), DEFAULT_PREFERENCES);

  savePreferences({ activeLottery: 'dlt', activeTab: 'analysis', activeStrategy: 'cold', chartMode: 'blue' }, storage);
  assert.deepEqual(loadPreferences(storage), {
    activeLottery: 'dlt',
    activeTab: 'analysis',
    activeStrategy: 'cold',
    chartMode: 'blue'
  });

  // 收藏去重与双彩种隔离
  const t1 = { front: ['01', '06', '12', '18', '25', '31'], back: ['09'], source: 'random' };
  const t2 = { front: ['02', '08', '14', '20', '27', '33'], back: ['12'], source: 'balanced' };
  const r1 = addSavedTicket('ssq', t1, storage);
  assert.equal(r1.added, true);
  const r2 = addSavedTicket('ssq', t2, storage);
  assert.equal(r2.list.length, 2);
  // 重复加入 t1 应置顶且不增加条数
  const r3 = addSavedTicket('ssq', { ...t1, source: 'hot' }, storage);
  assert.equal(r3.added, false);
  assert.equal(r3.duplicated, true);
  assert.equal(r3.list.length, 2);
  assert.equal(r3.list[0].key, buildTicketKey(t1.front, t1.back));
  assert.equal(loadSavedTickets('dlt', storage).length, 0);

  // 非法号码不写入
  const invalidRes = addSavedTicket('ssq', { front: ['01'], back: ['02'] }, storage);
  assert.equal(invalidRes.added, false);
  assert.equal(invalidRes.list.length, 2);

  // 移除与清空
  const afterRemove = removeSavedTicket('ssq', r3.list[0].id, storage);
  assert.equal(afterRemove.length, 1);
  assert.deepEqual(clearSavedTickets('ssq', storage), []);

  // 容量上限校验
  for (let i = 0; i < MAX_SAVED_TICKETS + 5; i++) {
    const b = String((i % 16) + 1).padStart(2, '0');
    const f1 = String((i % 20) + 1).padStart(2, '0');
    const f2 = String((i % 20) + 2).padStart(2, '0');
    addSavedTicket('ssq', { front: [f1, f2, '23', '26', '29', '33'], back: [b] }, storage);
  }
  assert.ok(loadSavedTickets('ssq', storage).length <= MAX_SAVED_TICKETS);
});

test('与 web/PREDICTION.md 真实契约字段逐项对齐（meta/prediction/random/analysis/trend）', () => {
  const contractPayload = {
    type: 'dlt',
    mode: 'all',
    strategy: 'balanced',
    meta: {
      totalIssues: 1000,
      recentWindow: 50,
      trendCount: 20,
      latest: { issue: '26143', date: '2026-12-14', front: ['02', '08', '15', '23', '31'], back: ['03', '09'] },
      earliestDate: '2020-04-29',
      dataSource: '本地历史档案'
    },
    strategies: [
      { key: 'balanced', label: '均衡加权' },
      { key: 'hot', label: '热号追击' },
      { key: 'cold', label: '冷号回补' }
    ],
    prediction: {
      lotteryType: 'dlt',
      strategy: 'balanced',
      strategyName: '均衡加权算法',
      strategyDesc: '综合大乐透历史频次与遗漏统计',
      front: ['01', '10', '18', '24', '33'],
      back: ['01', '07'],
      copyText: '【超级大乐透】前区：01 10 18 24 33 | 后区：01 07'
    },
    random: {
      lotteryType: 'dlt',
      front: ['03', '11', '19', '27', '35'],
      back: ['02', '10'],
      attempts: 1,
      copyText: '【超级大乐透】前区：03 11 19 27 35 | 后区：02 10'
    },
    analysis: {
      back: {
        hotBall: '07',
        hotCount: 192,
        coldBall: '05',
        coldOmit: 16,
        recommendedBall: '01 07',
        recommendedScore: '73.7',
        reason: '均衡潜力型',
        gridList: [{ ball: 1, label: '01', count: 180, recentCount: 8, omit: 2, widthPct: 94, isHighOmit: false }],
        highOmitLine: 12,
        backMax: 12,
        backLabel: '后区'
      },
      markov: {
        lastBack: '03 09',
        predicted: '06 07',
        transitions: 22,
        probability: '11.8',
        topCandidates: [{ ball: 6, label: '06', count: 22, prob: '11.8' }]
      },
      front: {
        hotList: [{ ball: 18, label: '18', recentCount: 13, count: 160, omit: 1 }],
        coldList: [{ ball: 32, label: '32', recentCount: 1, count: 130, omit: 22 }]
      },
      trend: {
        count: 2,
        rows: [
          { issue: '26142', date: '2026-12-12', front: ['01', '04', '12', '20', '30'], back: ['02', '08'] },
          { issue: '26143', date: '2026-12-14', front: ['02', '08', '15', '23', '31'], back: ['03', '09'] }
        ]
      }
    }
  };

  const normalized = normalizePredictionPayload(contractPayload, 'dlt', 'balanced');
  assert.equal(normalized.meta.total, 1000);
  assert.equal(normalized.meta.earliest, '2020-04-29');
  assert.equal(normalized.meta.latest.issue, '26143');
  assert.equal(normalized.activePrediction.copyText, '【超级大乐透】前区：01 10 18 24 33 | 后区：01 07');
  assert.equal(normalized.randomTicket.attempts, 1);
  assert.equal(normalized.backAnalysis.recommendedBall, '01 07');
  assert.equal(normalized.markov.predicted, '06 07');
  // analysis.trend.rows（从旧到新）应被标准化为最新期在前的 recentDraws，确保双轴走势图按时间正序渲染
  assert.deepEqual(normalized.recentDraws.map(r => r.issue), ['26143', '26142']);
});

test('合规文案校验：必须包含免责声明且绝不出现误导性命中率宣传词', () => {
  assert.equal(COMPLIANCE_DISCLAIMER.short, '历史统计不保证未来结果');
  assert.ok(COMPLIANCE_DISCLAIMER.full.includes('历史统计不保证未来结果'));

  const dir = path.dirname(fileURLToPath(import.meta.url));
  const filesToAudit = [
    path.join(dir, 'constants.mjs'),
    path.join(dir, 'adapter.mjs'),
    path.join(dir, 'storage.mjs'),
    path.join(dir, 'hooks.jsx'),
    path.join(dir, 'components.jsx'),
    path.join(dir, '..', 'src', 'App.jsx'),
    path.join(dir, '..', 'src', 'components', 'PredictionWorkspace.jsx'),
    path.join(dir, '..', 'index.html')
  ];
  const forbiddenPattern = /(命中率|中奖概率提升|稳中|高概率|必中)/;

  for (const file of filesToAudit) {
    const content = readFileSync(file, 'utf8');
    assert.equal(
      forbiddenPattern.test(content),
      false,
      `文件 ${path.basename(file)} 包含禁止宣传用语`
    );
  }
});
