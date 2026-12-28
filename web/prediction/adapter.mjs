/**
 * 预测与分析接口服务及响应标准化适配层
 * - 约定主接口：GET /api/prediction?type=ssq | dlt
 * - 严禁编造或伪造预测结果：任何缺失或非法的预测字段均返回 null，由 UI 呈现空态/未就绪态。
 */

import {
  PREDICTION_STRATEGIES,
  calcTicketMetrics,
  formatTicketCopyText,
  getLotteryMeta,
  getStrategyMeta,
  normalizeBallList,
  normalizeLotteryType,
  normalizeStrategyKey,
  padBall
} from './constants.mjs';

export const DEFAULT_PREDICTION_TIMEOUT_MS = 15000;

/**
 * 构建预测接口请求地址。
 * 默认严格输出 `/api/prediction?type=ssq` 或 `/api/prediction?type=dlt`。
 */
export function buildPredictionUrl(type, options = {}) {
  const safeType = normalizeLotteryType(type);
  const params = new URLSearchParams({ type: safeType });
  if (options.includeStrategy && options.strategy) {
    params.set('strategy', normalizeStrategyKey(options.strategy));
  }
  if (
    options.mode === 'all' ||
    options.mode === 'random' ||
    options.mode === 'predict' ||
    options.mode === 'analysis'
  ) {
    params.set('mode', options.mode);
  }
  if (
    Number.isInteger(options.trendCount) &&
    options.trendCount >= 1 &&
    options.trendCount <= 100
  ) {
    params.set('trendCount', String(options.trendCount));
  }
  return `/api/prediction?${params.toString()}`;
}

/**
 * 统一分类预测接口错误状态，便于桌面端、手机端与 3D 视图一致展示。
 */
export function classifyPredictionError(input) {
  if (input && typeof input === 'object' && typeof input.kind === 'string' && input.message) {
    return input;
  }

  const status = typeof input?.status === 'number' ? input.status : null;
  if (input?.name === 'AbortError' || input?.code === 'TIMEOUT') {
    return {
      kind: 'timeout',
      status: null,
      message: '预测分析接口响应超时，请稍后重试。',
      detail: '超过 15 秒未收到响应',
      retryable: true
    };
  }
  if (status === 404 || status === 501) {
    return {
      kind: 'not_ready',
      status,
      message: '预测与分析接口暂未就绪（GET /api/prediction 返回 ' + status + '）。',
      detail: '后端预测服务尚未接入或当前环境未启用该路由，前端不会编造假预测结果。',
      retryable: true
    };
  }
  if (status === 400) {
    return {
      kind: 'bad_request',
      status,
      message: '预测接口参数校验未通过，请重新选择彩种或策略后重试。',
      detail: input?.detail || 'HTTP 400',
      retryable: true
    };
  }
  if (status && status >= 500) {
    return {
      kind: 'server',
      status,
      message: '预测分析服务暂时异常（HTTP ' + status + '），请稍后重试。',
      detail: input?.detail || '服务端返回错误状态',
      retryable: true
    };
  }
  if (input?.code === 'INVALID_PAYLOAD') {
    return {
      kind: 'invalid_payload',
      status,
      message: '预测接口返回的数据格式无法识别，请检查接口契约后重试。',
      detail: input?.detail || '响应不是合法的 JSON 对象',
      retryable: true
    };
  }
  return {
    kind: 'network',
    status,
    message: '无法连接预测分析接口，请确认本地服务已启动后重试。',
    detail: input?.message || '网络请求失败',
    retryable: true
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickFirst(obj, keys) {
  if (!isPlainObject(obj)) return undefined;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) {
      return obj[key];
    }
  }
  return undefined;
}

function toFiniteNumber(value, fallback = null) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeMetrics(rawMetrics, front, type) {
  const computed = calcTicketMetrics(front, type);
  if (!isPlainObject(rawMetrics)) return computed;
  return {
    sum: toFiniteNumber(rawMetrics.sum, computed.sum),
    odd: toFiniteNumber(rawMetrics.odd, computed.odd),
    even: toFiniteNumber(rawMetrics.even, computed.even),
    oddEvenText: typeof rawMetrics.oddEvenText === 'string' && rawMetrics.oddEvenText
      ? rawMetrics.oddEvenText
      : computed.oddEvenText,
    big: toFiniteNumber(rawMetrics.big, computed.big),
    small: toFiniteNumber(rawMetrics.small, computed.small),
    bigSmallText: typeof rawMetrics.bigSmallText === 'string' && rawMetrics.bigSmallText
      ? rawMetrics.bigSmallText
      : computed.bigSmallText,
    zones: Array.isArray(rawMetrics.zones) && rawMetrics.zones.length === 3
      ? rawMetrics.zones.map(Number)
      : computed.zones,
    zoneText: typeof rawMetrics.zoneText === 'string' && rawMetrics.zoneText
      ? rawMetrics.zoneText
      : computed.zoneText,
    span: toFiniteNumber(rawMetrics.span, computed.span),
    serialCount: toFiniteNumber(rawMetrics.serialCount, computed.serialCount)
  };
}

/**
 * 标准化单注号码对象（随机选号或算法推荐）。
 * 号码数量或范围不合法时直接返回 null，绝不补造。
 */
export function normalizeTicket(raw, type, options = {}) {
  if (!isPlainObject(raw)) return null;
  const meta = getLotteryMeta(type);
  if ([raw.lotteryType, raw.type].some(value => value != null && value !== meta.key)) return null;
  const rawFront = pickFirst(raw, ['front', 'red', 'frontBalls', 'reds']);
  const rawBack = pickFirst(raw, ['back', 'blue', 'backBalls', 'blues']);
  const front = normalizeBallList(rawFront, meta.frontMax);
  const back = normalizeBallList(rawBack, meta.backMax);

  if (front.length !== meta.frontCount || back.length !== meta.backCount) {
    return null;
  }

  const metrics = normalizeMetrics(raw.metrics, front, meta.key);
  const strategyRaw = pickFirst(raw, ['strategy', 'key', 'mode']);
  const strategy = options.strategy || (strategyRaw ? normalizeStrategyKey(strategyRaw) : null);
  const strategyInfo = strategy ? getStrategyMeta(strategy) : null;

  return {
    lotteryType: meta.key,
    front,
    back,
    metrics,
    attempts: toFiniteNumber(raw.attempts, null),
    copyText: formatTicketCopyText(front, back, meta.key),
    strategy,
    strategyName: typeof raw.strategyName === 'string' && raw.strategyName
      ? raw.strategyName
      : typeof raw.name === 'string' && raw.name
        ? raw.name
        : strategyInfo?.badge || null,
    strategyDesc: typeof raw.strategyDesc === 'string' && raw.strategyDesc
      ? raw.strategyDesc
      : typeof raw.desc === 'string' && raw.desc
        ? raw.desc
        : typeof raw.description === 'string' && raw.description
          ? raw.description
          : strategyInfo?.summary || ''
  };
}

function normalizeGridItem(item, maxCount, highOmitLine, maxNum) {
  if (!isPlainObject(item)) return null;
  const ball = toFiniteNumber(item.ball ?? item.number ?? item.label, null);
  if (!Number.isInteger(ball) || ball < 1 || ball > maxNum) return null;
  const count = Math.max(0, toFiniteNumber(item.count ?? item.freq ?? item.frequency, 0));
  const recentCount = Math.max(0, toFiniteNumber(item.recentCount ?? item.recent, 0));
  const omit = Math.max(0, toFiniteNumber(item.omit ?? item.missing ?? item.gap, 0));
  const computedPct = maxCount > 0 ? Math.round((count / maxCount) * 100) : 0;
  const widthPct = Math.min(100, Math.max(0, toFiniteNumber(item.widthPct, computedPct)));
  return {
    ball,
    label: typeof item.label === 'string' && item.label.trim() ? padBall(item.label) || item.label : padBall(ball),
    count,
    recentCount,
    omit,
    prob: toFiniteNumber(item.prob, null),
    widthPct,
    isHighOmit: typeof item.isHighOmit === 'boolean' ? item.isHighOmit : omit > highOmitLine
  };
}

export function normalizeBackAnalysis(raw, type) {
  if (!isPlainObject(raw)) return null;
  const meta = getLotteryMeta(type);
  const rawGrid = pickFirst(raw, ['gridList', 'grid', 'items', 'omissionGrid', 'balls']);
  const highOmitLine = toFiniteNumber(raw.highOmitLine, meta.backHighOmit);
  const maxCount = Array.isArray(rawGrid)
    ? Math.max(1, ...rawGrid.map(item => toFiniteNumber(item?.count ?? item?.freq ?? item?.frequency, 0)))
    : 1;

  const gridList = Array.isArray(rawGrid)
    ? rawGrid
      .map(item => normalizeGridItem(item, maxCount, highOmitLine, meta.backMax))
      .filter(Boolean)
      .sort((a, b) => a.ball - b.ball)
    : [];

  const hotBall = pickFirst(raw, ['hotBall', 'hot']);
  const coldBall = pickFirst(raw, ['coldBall', 'cold']);
  const recommendedBall = pickFirst(raw, ['recommendedBall', 'recommended', 'focusBall']);

  if (!hotBall && !coldBall && !recommendedBall && !gridList.length) {
    return null;
  }

  const formatBallText = (val) => {
    if (Array.isArray(val)) return normalizeBallList(val, meta.backMax).join(' ');
    if (typeof val === 'number') return padBall(val);
    return typeof val === 'string' ? val.trim() : '';
  };

  return {
    hotBall: formatBallText(hotBall) || '--',
    hotCount: toFiniteNumber(raw.hotCount, null),
    coldBall: formatBallText(coldBall) || '--',
    coldOmit: toFiniteNumber(raw.coldOmit, null),
    recommendedBall: formatBallText(recommendedBall) || '--',
    recommendedScore: raw.recommendedScore !== undefined && raw.recommendedScore !== null
      ? String(raw.recommendedScore)
      : '--',
    reason: typeof raw.reason === 'string' ? raw.reason.trim() : '',
    gridList,
    highOmitLine,
    backMax: toFiniteNumber(raw.backMax, meta.backMax),
    backLabel: typeof raw.backLabel === 'string' && raw.backLabel ? raw.backLabel : meta.backLabel
  };
}

export function normalizeMarkov(raw, type) {
  if (!isPlainObject(raw)) return null;
  const meta = getLotteryMeta(type);
  const rawCandidates = pickFirst(raw, ['topCandidates', 'candidates', 'top', 'nextCandidates']);
  const topCandidates = Array.isArray(rawCandidates)
    ? rawCandidates
      .map(item => {
        if (!isPlainObject(item)) return null;
        const ball = toFiniteNumber(item.ball ?? item.label, null);
        if (!Number.isInteger(ball) || ball < 1 || ball > meta.backMax) return null;
        return {
          ball,
          label: padBall(ball),
          count: toFiniteNumber(item.count, null),
          prob: item.prob !== undefined && item.prob !== null ? String(item.prob) : '--'
        };
      })
      .filter(Boolean)
    : [];

  const lastBackRaw = pickFirst(raw, ['lastBack', 'lastBlue', 'from']);
  const predictedRaw = pickFirst(raw, ['predicted', 'recommended', 'next']);
  const formatBack = (val) => {
    if (Array.isArray(val)) return normalizeBallList(val, meta.backMax).join(' ');
    if (typeof val === 'number') return padBall(val);
    return typeof val === 'string' ? val.trim() : '';
  };

  const lastBack = formatBack(lastBackRaw);
  const predicted = formatBack(predictedRaw);
  if (!lastBack && !predicted && !topCandidates.length) return null;

  return {
    lastBack: lastBack || '--',
    predicted: predicted || '--',
    transitions: toFiniteNumber(raw.transitions, null),
    probability: raw.probability !== undefined && raw.probability !== null ? String(raw.probability) : '--',
    topCandidates
  };
}

export function normalizeFrontAnalysis(raw, rootPayload, type) {
  const meta = getLotteryMeta(type);
  const source = isPlainObject(raw) ? raw : {};
  const rawHot = pickFirst(source, ['hotList', 'hot']) ?? pickFirst(rootPayload, ['frontHotList', 'redHotList']);
  const rawCold = pickFirst(source, ['coldList', 'cold']) ?? pickFirst(rootPayload, ['frontColdList', 'redColdList']);

  const normalizeList = (list) => Array.isArray(list)
    ? list
      .map(item => normalizeGridItem(item, 1, meta.frontHighOmit, meta.frontMax))
      .filter(Boolean)
    : [];

  return {
    hotList: normalizeList(rawHot),
    coldList: normalizeList(rawCold)
  };
}

export function normalizeRecentDraws(rawList, type) {
  if (!Array.isArray(rawList)) return [];
  const meta = getLotteryMeta(type);
  const rows = [];
  for (const item of rawList) {
    if (!isPlainObject(item)) continue;
    const front = normalizeBallList(pickFirst(item, ['front', 'red']), meta.frontMax);
    const back = normalizeBallList(pickFirst(item, ['back', 'blue']), meta.backMax);
    if (!String(item.issue ?? '').trim() || front.length !== meta.frontCount || back.length !== meta.backCount) continue;
    rows.push({
      issue: String(item.issue).trim(),
      date: String(item.date ?? ''),
      front,
      back
    });
  }
  return rows;
}

function extractStrategyPredictions(payload, type, allowImplicitBalanced) {
  const predictions = { balanced: null, hot: null, cold: null };
  const put = (item, key) => {
    if (!isPlainObject(item) || !Object.hasOwn(predictions, key)) return;
    if ([item.strategy, item.key].some(value => value != null && value !== key)) return;
    const ticket = normalizeTicket(item, type, { strategy: key });
    if (ticket) predictions[key] = ticket;
  };
  const multiSource = pickFirst(payload, ['predictions', 'strategies', 'recommendations'])
    ?? pickFirst(payload?.picks, ['strategies', 'predictions']);

  if (Array.isArray(multiSource)) {
    for (const item of multiSource) {
      put(item, item?.strategy ?? item?.key);
    }
  } else if (isPlainObject(multiSource)) {
    for (const { key } of PREDICTION_STRATEGIES) {
      put(multiSource[key], key);
    }
  }

  const singleSource = pickFirst(payload, ['prediction', 'predictTicket', 'recommended', 'algorithmTicket']);
  if (isPlainObject(singleSource)) {
    // 只有基础请求允许兼容未标记的旧均衡响应，不能把请求参数当成结果的策略。
    const key = payload.strategy ?? singleSource.strategy ?? singleSource.key
      ?? (allowImplicitBalanced ? 'balanced' : null);
    put(singleSource, key);
  }

  return predictions;
}

/**
 * 将后端 /api/prediction 响应标准化为统一视图模型。
 * 支持多种常见字段组织方式，但绝不伪造任何缺失号码。
 */
export function normalizePredictionPayload(payload, type, requestedStrategy = 'balanced', { allowImplicitBalanced = true } = {}) {
  const safeType = normalizeLotteryType(payload?.type ?? payload?.lotteryType ?? type);
  const safeStrategy = normalizeStrategyKey(requestedStrategy);
  const empty = {
    lotteryType: safeType,
    meta: { total: null, latest: null, earliest: '', dataSource: '', generatedAt: '' },
    randomTicket: null,
    predictions: { balanced: null, hot: null, cold: null },
    availableStrategies: [],
    activePrediction: null,
    backAnalysis: null,
    markov: null,
    frontAnalysis: { hotList: [], coldList: [] },
    recentDraws: [],
    hasAnyPredictionData: false,
    missingSections: ['randomTicket', 'predictions', 'backAnalysis', 'markov', 'frontAnalysis']
  };

  if (!isPlainObject(payload)) return empty;

  const analysisRoot = isPlainObject(payload.analysis) ? payload.analysis : {};
  const randomSource = pickFirst(payload, ['randomTicket', 'random', 'randomPick'])
    ?? pickFirst(payload.picks, ['random', 'randomTicket']);
  const randomTicket = normalizeTicket(randomSource, safeType);

  const predictions = extractStrategyPredictions(payload, safeType, allowImplicitBalanced);
  const availableStrategies = Object.entries(predictions)
    .filter(([, ticket]) => Boolean(ticket))
    .map(([key]) => key);
  const activePrediction = predictions[safeStrategy];

  const backAnalysis = normalizeBackAnalysis(
    pickFirst(payload, ['backAnalysis', 'blueAnalysis'])
      ?? pickFirst(analysisRoot, ['backAnalysis', 'back', 'blueAnalysis']),
    safeType
  );

  const markov = normalizeMarkov(
    pickFirst(payload, ['markov', 'backMarkov'])
      ?? pickFirst(analysisRoot, ['markov', 'backMarkov']),
    safeType
  );

  const frontAnalysis = normalizeFrontAnalysis(
    pickFirst(payload, ['frontAnalysis', 'redAnalysis'])
      ?? pickFirst(analysisRoot, ['frontAnalysis', 'front', 'redAnalysis']),
    payload,
    safeType
  );

  const directRecent = pickFirst(payload, ['recentDraws', 'recent'])
    ?? pickFirst(analysisRoot, ['recentDraws', 'recent']);
  const trendSource = pickFirst(payload, ['trend', 'trendDraws'])
    ?? pickFirst(analysisRoot, ['trend', 'trendDraws']);

  // web/PREDICTION.md 约定：
  // - analysis.recentDraws 为最新期在前（降序）
  // - analysis.trend 为 { count, rows }，且 rows 为时间正序（从旧到新）
  let recentDraws = [];
  if (Array.isArray(directRecent) && directRecent.length) {
    recentDraws = normalizeRecentDraws(directRecent, safeType);
  } else if (isPlainObject(trendSource) && Array.isArray(trendSource.rows)) {
    recentDraws = normalizeRecentDraws(trendSource.rows, safeType).reverse();
  } else if (Array.isArray(trendSource)) {
    recentDraws = normalizeRecentDraws(trendSource, safeType);
  }

  const latestRaw = pickFirst(payload, ['latest', 'latestDraw']) ?? pickFirst(payload.meta, ['latest']);
  const latestNormalized = normalizeRecentDraws(latestRaw ? [latestRaw] : [], safeType)[0] || null;

  const meta = {
    total: toFiniteNumber(
      pickFirst(payload, ['total', 'totalIssues'])
        ?? pickFirst(payload.meta, ['totalIssues', 'total']),
      null
    ),
    recentWindow: toFiniteNumber(payload.meta?.recentWindow, 50),
    trendCount: toFiniteNumber(payload.meta?.trendCount ?? trendSource?.count, recentDraws.length || 20),
    latest: latestNormalized,
    earliest: String(
      pickFirst(payload, ['earliest', 'earliestDate'])
        ?? pickFirst(payload.meta, ['earliestDate', 'earliest'])
        ?? ''
    ),
    dataSource: String(pickFirst(payload, ['dataSource', 'source']) ?? payload.meta?.dataSource ?? ''),
    generatedAt: String(pickFirst(payload, ['generatedAt', 'updatedAt', 'timestamp']) ?? payload.meta?.generatedAt ?? '')
  };

  const missingSections = [];
  if (!randomTicket) missingSections.push('randomTicket');
  if (!availableStrategies.length) missingSections.push('predictions');
  if (!backAnalysis) missingSections.push('backAnalysis');
  if (!markov) missingSections.push('markov');
  if (!frontAnalysis.hotList.length && !frontAnalysis.coldList.length) missingSections.push('frontAnalysis');

  const hasAnyPredictionData = Boolean(
    randomTicket ||
    availableStrategies.length ||
    backAnalysis ||
    markov ||
    frontAnalysis.hotList.length ||
    frontAnalysis.coldList.length ||
    recentDraws.length
  );

  return {
    lotteryType: safeType,
    meta,
    randomTicket,
    predictions,
    availableStrategies,
    activePrediction,
    backAnalysis,
    markov,
    frontAnalysis,
    recentDraws,
    hasAnyPredictionData,
    missingSections
  };
}

/**
 * 合并两次同彩种响应（例如先加载了基础预测，再按策略或随机模式刷新局部字段）。
 */
export function mergePredictionData(previous, incoming, requestedStrategy = 'balanced') {
  if (!previous || previous.lotteryType !== incoming.lotteryType) {
    return incoming;
  }
  const mergedPredictions = {
    balanced: incoming.predictions.balanced || previous.predictions.balanced,
    hot: incoming.predictions.hot || previous.predictions.hot,
    cold: incoming.predictions.cold || previous.predictions.cold
  };
  const safeStrategy = normalizeStrategyKey(requestedStrategy);
  const availableStrategies = Object.entries(mergedPredictions)
    .filter(([, ticket]) => Boolean(ticket))
    .map(([key]) => key);

  return {
    ...previous,
    ...incoming,
    meta: {
      total: incoming.meta.total ?? previous.meta.total,
      latest: incoming.meta.latest || previous.meta.latest,
      earliest: incoming.meta.earliest || previous.meta.earliest,
      dataSource: incoming.meta.dataSource || previous.meta.dataSource,
      generatedAt: incoming.meta.generatedAt || previous.meta.generatedAt
    },
    randomTicket: incoming.randomTicket || previous.randomTicket,
    predictions: mergedPredictions,
    availableStrategies,
    activePrediction: mergedPredictions[safeStrategy],
    backAnalysis: incoming.backAnalysis || previous.backAnalysis,
    markov: incoming.markov || previous.markov,
    frontAnalysis: (incoming.frontAnalysis.hotList.length || incoming.frontAnalysis.coldList.length)
      ? incoming.frontAnalysis
      : previous.frontAnalysis,
    recentDraws: incoming.recentDraws.length ? incoming.recentDraws : previous.recentDraws,
    hasAnyPredictionData: incoming.hasAnyPredictionData || previous.hasAnyPredictionData
  };
}

// 号码不完整的行已在 normalizeRecentDraws 中剔除。只在档案本身较短时缩短窗口。
function hasCompleteTrend(rows, count, total) {
  const expected = Number.isInteger(total) && total >= 0 ? Math.min(count, total) : count;
  return expected > 0 && rows.length === expected &&
    new Set(rows.map(row => row.issue)).size === expected;
}

function validateAnalysis(data, count) {
  const { meta, recentDraws, backAnalysis, markov, frontAnalysis } = data;
  if (!hasCompleteTrend(recentDraws, count, meta.total) ||
      meta.trendCount !== recentDraws.length ||
      (meta.latest && meta.latest.issue !== recentDraws[0].issue)) {
    throw classifyPredictionError({ code: 'INVALID_PAYLOAD', detail: `近 ${count} 期走势数据不完整或期号不符` });
  }
  const { backMax } = getLotteryMeta(data.lotteryType);
  const grid = backAnalysis?.gridList;
  if (!markov || grid?.length !== backMax || new Set(grid.map(item => item.ball)).size !== backMax ||
      frontAnalysis.hotList.length !== 6 || frontAnalysis.coldList.length !== 6) {
    throw classifyPredictionError({ code: 'INVALID_PAYLOAD', detail: '未返回完整的分区统计结果' });
  }
}

/** 请求预测分析接口，校验本次请求的彩种、模式和结果。 */
export async function fetchPrediction(type, options = {}) {
  const {
    strategy = 'balanced',
    includeStrategy = false,
    mode = '',
    trendCount = null,
    signal,
    timeoutMs = DEFAULT_PREDICTION_TIMEOUT_MS,
    fetchImpl = globalThis.fetch
  } = options;

  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const url = buildPredictionUrl(type, { strategy, includeStrategy, mode, trendCount });
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });

    if (!response.ok) {
      let errorDetail = '';
      try {
        const errBody = await response.json();
        if (typeof errBody?.error === 'string') errorDetail = errBody.error;
      } catch {
        // 忽略非 JSON 错误体
      }
      throw classifyPredictionError({ status: response.status, detail: errorDetail });
    }

    let rawJson;
    try {
      rawJson = await response.json();
    } catch {
      throw classifyPredictionError({ code: 'INVALID_PAYLOAD', status: response.status });
    }

    if (!isPlainObject(rawJson)) {
      throw classifyPredictionError({ code: 'INVALID_PAYLOAD', status: response.status });
    }

    if (controller.signal.aborted) throw new DOMException('aborted', 'AbortError');
    const expectedType = normalizeLotteryType(type);
    if ((rawJson.type ?? rawJson.lotteryType) !== expectedType ||
        (rawJson.lotteryType != null && rawJson.lotteryType !== expectedType) ||
        (mode && rawJson.mode !== mode) ||
        (mode === 'predict' && rawJson.strategy && rawJson.strategy !== strategy)) {
      throw classifyPredictionError({ code: 'INVALID_PAYLOAD', detail: '响应与当前彩种、策略或请求模式不一致' });
    }
    const data = normalizePredictionPayload(rawJson, type, strategy, { allowImplicitBalanced: !includeStrategy });
    if (mode === 'analysis') validateAnalysis(data, trendCount ?? 20);
    if (mode === 'random' && (!data.randomTicket || data.randomTicket.strategy)) {
      throw classifyPredictionError({ code: 'INVALID_PAYLOAD', detail: '未返回有效的随机组合' });
    }
    if (mode === 'predict' && !data.predictions[strategy]) {
      throw classifyPredictionError({ code: 'INVALID_PAYLOAD', detail: '未返回当前策略的完整号码' });
    }
    return data;
  } catch (err) {
    if (timedOut) {
      throw classifyPredictionError({ code: 'TIMEOUT' });
    }
    if (signal?.aborted) {
      const abortErr = new Error('aborted');
      abortErr.name = 'AbortError';
      abortErr.cancelled = true;
      throw abortErr;
    }
    throw classifyPredictionError(err);
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * 当预测接口未直接提供 recentDraws 时，从已有的真实历史开奖接口读取最近 N 期，
 * 仅用于绘制真实历史走势图，不涉及任何预测编造。
 */
export async function fetchRecentDrawsFromHistory(type, options = {}) {
  const { count = 20, signal, fetchImpl = globalThis.fetch } = options;
  const safeType = normalizeLotteryType(type);
  const pagesNeeded = Math.ceil(count / 8);
  const collected = [];
  const seen = new Set();
  let total = null;

  for (let page = 1; page <= pagesNeeded; page++) {
    signal?.throwIfAborted();
    const res = await fetchImpl(`/api/history?type=${safeType}&page=${page}`, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal
    });
    if (!res.ok) {
      throw new Error(`历史开奖接口返回 HTTP ${res.status}`);
    }
    const body = await res.json();
    if (page === 1) total = body?.total;
    const normalized = normalizeRecentDraws(body?.rows, safeType);
    for (const row of normalized) {
      if (!seen.has(row.issue)) {
        seen.add(row.issue);
        collected.push(row);
      }
    }
    if (!body?.pages || page >= body.pages || collected.length >= count) {
      break;
    }
  }

  const rows = collected.slice(0, count);
  if (!hasCompleteTrend(rows, count, total)) {
    throw new Error(`历史开奖接口未返回近 ${count} 期所需的完整数据。`);
  }
  return rows;
}

export const INITIAL_PREDICTION_STATE = Object.freeze({
  status: 'idle', // 'idle' | 'loading' | 'ready' | 'empty' | 'error'
  data: null,
  error: null,
  refreshing: false
});

/**
 * 预测数据状态流转 Reducer（纯函数，可用于 React Hook 或外部状态容器复用）。
 */
export function predictionReducer(state, action) {
  switch (action.type) {
    case 'RESET':
      return { ...INITIAL_PREDICTION_STATE };
    case 'REQUEST_START':
      return {
        ...state,
        status: state.data ? state.status : 'loading',
        refreshing: Boolean(state.data),
        error: null
      };
    case 'REQUEST_SUCCESS': {
      const merged = action.merge && state.data
        ? mergePredictionData(state.data, action.payload, action.strategy)
        : action.payload;
      return {
        status: merged.hasAnyPredictionData ? 'ready' : 'empty',
        data: merged,
        error: null,
        refreshing: false
      };
    }
    case 'REQUEST_ERROR':
      return {
        ...state,
        status: 'error',
        error: classifyPredictionError(action.error),
        refreshing: false
      };
    default:
      return state;
  }
}
