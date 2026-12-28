const { getLotteryConfig, formatTicketCopyText } = require('../utils/common');
const {
  analyzeBackBalls,
  analyzeFrontBalls,
  analyzeBackMarkov,
  generateFilteredRandomTicket,
  predictBySimpleAlgorithm
} = require('../utils/analyzer');

const VALID_TYPES = new Set(['ssq', 'dlt']);
const STRATEGIES = [
  { key: 'balanced', label: '均衡加权' },
  { key: 'hot', label: '热号追击' },
  { key: 'cold', label: '冷号回补' }
];
const VALID_STRATEGIES = new Set(STRATEGIES.map(item => item.key));
const VALID_MODES = new Set(['all', 'predict', 'random', 'analysis']);

const RECENT_WINDOW = 50;
const DEFAULT_TREND_COUNT = 20;
const MAX_TREND_COUNT = 100;

function cloneLotteryConfig(type) {
  const cfg = getLotteryConfig(type);
  return {
    ...cfg,
    zoneBounds: [...cfg.zoneBounds],
    sumRange: [...cfg.sumRange],
    oddRange: [...cfg.oddRange],
    bigRange: [...cfg.bigRange]
  };
}

/**
 * 校验并标准化 /api/prediction 查询参数
 */
function parsePredictionParams(params = {}) {
  const { type, strategy, mode, trendCount } = params;

  if (typeof type !== 'string' || !VALID_TYPES.has(type)) {
    return { ok: false, error: '参数错误：type 仅支持 ssq 或 dlt' };
  }

  const resolvedStrategy = strategy === undefined ? 'balanced' : strategy;
  if (typeof resolvedStrategy !== 'string' || !VALID_STRATEGIES.has(resolvedStrategy)) {
    return { ok: false, error: '参数错误：strategy 仅支持 balanced、hot 或 cold' };
  }

  const resolvedMode = mode === undefined ? 'all' : mode;
  if (typeof resolvedMode !== 'string' || !VALID_MODES.has(resolvedMode)) {
    return { ok: false, error: '参数错误：mode 仅支持 all、predict、random 或 analysis' };
  }

  let resolvedTrendCount = DEFAULT_TREND_COUNT;
  if (trendCount !== undefined) {
    const raw = String(trendCount);
    if (!/^\d+$/.test(raw)) {
      return { ok: false, error: `参数错误：trendCount 必须为 1-${MAX_TREND_COUNT} 的整数` };
    }
    const parsed = Number(raw);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_TREND_COUNT) {
      return { ok: false, error: `参数错误：trendCount 必须为 1-${MAX_TREND_COUNT} 的整数` };
    }
    resolvedTrendCount = parsed;
  }

  return {
    ok: true,
    value: {
      type,
      strategy: resolvedStrategy,
      mode: resolvedMode,
      trendCount: resolvedTrendCount
    }
  };
}

/**
 * 复用微信小程序原算法生成完整预测、选号与深度分析数据包
 * @param {Array} historyList 按最新期在前排列的标准历史数组
 * @param {Object} options { type, strategy, mode, trendCount }
 */
function buildPredictionPayload(historyList, options = {}) {
  const type = VALID_TYPES.has(options.type) ? options.type : 'ssq';
  const strategy = VALID_STRATEGIES.has(options.strategy) ? options.strategy : 'balanced';
  const mode = VALID_MODES.has(options.mode) ? options.mode : 'all';
  const trendCount = Number.isInteger(options.trendCount) && options.trendCount >= 1
    ? Math.min(options.trendCount, MAX_TREND_COUNT)
    : DEFAULT_TREND_COUNT;

  const list = Array.isArray(historyList) ? historyList : [];
  const latest = list.find(row => row && row.date) || list[0] || null;
  const earliestDate = list.findLast(row => row && row.date)?.date || '';
  const actualTrendCount = Math.min(trendCount, list.length);

  let prediction = null;
  if (mode === 'all' || mode === 'predict') {
    if (list.length > 0) {
      const ticket = predictBySimpleAlgorithm(list, strategy, type);
      prediction = {
        ...ticket,
        copyText: formatTicketCopyText(ticket.front, ticket.back, type)
      };
    }
  }

  let random = null;
  if (mode === 'all' || mode === 'random') {
    const ticket = generateFilteredRandomTicket(list, type);
    random = {
      ...ticket,
      copyText: formatTicketCopyText(ticket.front, ticket.back, type)
    };
  }

  let analysis = null;
  if (mode === 'all' || mode === 'analysis') {
    const recentDesc = list.slice(0, actualTrendCount);
    analysis = {
      back: analyzeBackBalls(list, type),
      markov: analyzeBackMarkov(list, type),
      front: analyzeFrontBalls(list, type),
      recentDraws: recentDesc,
      trend: {
        count: actualTrendCount,
        rows: [...recentDesc].reverse()
      }
    };
  }

  return {
    type,
    mode,
    strategy,
    lottery: cloneLotteryConfig(type),
    meta: {
      total: list.length,
      totalIssues: list.length,
      recentWindow: RECENT_WINDOW,
      trendCount: actualTrendCount,
      latest,
      earliest: earliestDate,
      earliestDate,
      dataSource: '本地历史档案'
    },
    strategies: STRATEGIES.map(item => ({ ...item })),
    prediction,
    random,
    analysis
  };
}

module.exports = {
  STRATEGIES,
  RECENT_WINDOW,
  DEFAULT_TREND_COUNT,
  MAX_TREND_COUNT,
  parsePredictionParams,
  buildPredictionPayload
};
