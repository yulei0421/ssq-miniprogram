const {
  getLotteryConfig,
  padBall,
  normalizeBackList,
  getRandomInt,
  buildTicketKey,
  buildHistoryKeySet,
  calcTicketMetrics
} = require('./common');

const RECENT_WINDOW = 50;

// 轻量内存缓存：避免切换双色球/大乐透时重复遍历 2000+ 期历史数据造成主线程卡顿
const statsCache = new Map();
const keySetCache = new Map();

function buildCacheKey(prefix, historyList, lotteryType) {
  const headIssue = historyList && historyList[0] ? historyList[0].issue : 'empty';
  return `${prefix}:${lotteryType}:${historyList ? historyList.length : 0}:${headIssue}`;
}

function getCachedHistoryKeySet(historyList, lotteryType) {
  const key = buildCacheKey('keys', historyList, lotteryType);
  if (keySetCache.has(key)) return keySetCache.get(key);
  const set = buildHistoryKeySet(historyList);
  if (keySetCache.size > 6) keySetCache.clear();
  keySetCache.set(key, set);
  return set;
}

/**
 * 统一统计前区（红球）或后区（蓝球）的全局频次、近 50 期频次与当前遗漏期数
 * 兼容双色球（33选6 + 16选1）与超级大乐透（35选5 + 12选2）
 */
function computeBallStats(historyList, ballType, lotteryType = 'ssq') {
  const cacheKey = buildCacheKey(`stats_${ballType}`, historyList, lotteryType);
  if (statsCache.has(cacheKey)) {
    return statsCache.get(cacheKey);
  }

  const cfg = getLotteryConfig(lotteryType);
  const maxNum = ballType === 'front' ? cfg.frontMax : cfg.backMax;
  const highOmitLine = ballType === 'front' ? cfg.frontHighOmit : cfg.backHighOmit;
  const total = historyList.length || 1;
  const recentLimit = Math.min(RECENT_WINDOW, historyList.length);

  const map = {};
  for (let i = 1; i <= maxNum; i++) {
    map[i] = {
      ball: i,
      label: padBall(i),
      count: 0,
      recentCount: 0,
      lastIndex: -1,
      omit: historyList.length
    };
  }

  for (let idx = 0; idx < historyList.length; idx++) {
    const draw = historyList[idx];
    const nums =
      ballType === 'front'
        ? draw.front.map(Number)
        : normalizeBackList(draw.back).map(Number);

    for (let j = 0; j < nums.length; j++) {
      const n = nums[j];
      if (!map[n]) continue;
      map[n].count++;
      if (idx < recentLimit) map[n].recentCount++;
      if (map[n].lastIndex === -1) map[n].lastIndex = idx;
    }
  }

  let maxCount = 1;
  let maxRecentCount = 1;
  let maxOmit = 1;
  const items = [];

  for (let i = 1; i <= maxNum; i++) {
    const stat = map[i];
    stat.omit = stat.lastIndex === -1 ? historyList.length : stat.lastIndex;
    stat.prob = Number(((stat.count / total) * 100).toFixed(2));
    if (stat.count > maxCount) maxCount = stat.count;
    if (stat.recentCount > maxRecentCount) maxRecentCount = stat.recentCount;
    if (stat.omit > maxOmit) maxOmit = stat.omit;
    items.push(stat);
  }

  items.forEach((item) => {
    item.widthPct = Math.round((item.count / maxCount) * 100);
    item.isHighOmit = item.omit > highOmitLine;
  });

  const result = { items, maxCount, maxRecentCount, maxOmit };
  if (statsCache.size > 12) statsCache.clear();
  statsCache.set(cacheKey, result);
  return result;
}

/**
 * 后区（蓝球）深度分析：热号、遗漏之王、综合加权推荐 + 动态推荐理由 + 全景网格
 */
function analyzeBackBalls(historyList, lotteryType = 'ssq') {
  if (!historyList || historyList.length === 0) return null;

  const cfg = getLotteryConfig(lotteryType);
  const { items, maxCount } = computeBallStats(historyList, 'back', lotteryType);
  let hotItem = items[0];
  let coldItem = items[0];

  const scored = items.map((item) => {
    if (item.count > hotItem.count) hotItem = item;
    if (item.omit > coldItem.omit) coldItem = item;

    const normProb = item.count / maxCount;
    const normOmit = Math.min(item.omit / cfg.backOmitCap, 1);
    const score = normProb * 0.6 + normOmit * 0.4;
    return { ...item, score };
  });

  const sortedByScore = [...scored].sort((a, b) => b.score - a.score);
  const picked = sortedByScore.slice(0, cfg.backCount);
  const best = picked[0];
  const recommendedText = picked
    .map((p) => p.label)
    .sort((a, b) => Number(a) - Number(b))
    .join(' ');

  const probWeight = (best.count / maxCount) * 0.6;
  const omitWeight = Math.min(best.omit / cfg.backOmitCap, 1) * 0.4;

  let reason = '';
  if (probWeight > omitWeight * 1.5) {
    reason = `推荐焦点 ${best.label} 属于【高频热码】，历史累计出现 ${best.count} 次（近 50 期出现 ${best.recentCount} 次），活跃惯性突出，在综合加权模型中排名前列。`;
  } else if (omitWeight > probWeight * 1.5) {
    reason = `推荐焦点 ${best.label} 属于【长遗漏回补型】，已连续 ${best.omit} 期未出，遗漏指标处于高位，统计回补权重显著。`;
  } else {
    reason = `推荐焦点 ${best.label} 属于【均衡潜力型】，在出现频次（${best.count} 次）与当前遗漏（${best.omit} 期）之间达到平衡点，综合评分领先。`;
  }

  return {
    hotBall: hotItem.label,
    hotCount: hotItem.count,
    coldBall: coldItem.label,
    coldOmit: coldItem.omit,
    recommendedBall: recommendedText,
    recommendedScore: (best.score * 100).toFixed(1),
    reason,
    gridList: items,
    highOmitLine: cfg.backHighOmit,
    backMax: cfg.backMax,
    backLabel: cfg.backLabel
  };
}

/**
 * 前区（红球）冷热榜单统计（Top 6）
 */
function analyzeFrontBalls(historyList, lotteryType = 'ssq') {
  if (!historyList || historyList.length === 0) {
    return { hotList: [], coldList: [] };
  }
  const { items } = computeBallStats(historyList, 'front', lotteryType);
  const hotList = [...items]
    .sort((a, b) => b.recentCount - a.recentCount || b.count - a.count)
    .slice(0, 6);
  const coldList = [...items]
    .sort((a, b) => b.omit - a.omit || a.count - b.count)
    .slice(0, 6);

  return { hotList, coldList };
}

/**
 * 马尔可夫链状态转移预测（同时兼容单蓝球与双后区）
 */
function analyzeBackMarkov(historyList, lotteryType = 'ssq') {
  const cfg = getLotteryConfig(lotteryType);
  if (!historyList || historyList.length < 2) {
    return { lastBack: '--', predicted: '--', transitions: 0, probability: '0.0', topCandidates: [] };
  }

  const size = cfg.backMax + 1;
  const matrix = Array.from({ length: size }, () => new Array(size).fill(0));

  for (let i = historyList.length - 1; i > 0; i--) {
    const currBacks = normalizeBackList(historyList[i].back).map(Number);
    const nextBacks = normalizeBackList(historyList[i - 1].back).map(Number);
    for (let a = 0; a < currBacks.length; a++) {
      for (let b = 0; b < nextBacks.length; b++) {
        const c = currBacks[a];
        const n = nextBacks[b];
        if (c >= 1 && c <= cfg.backMax && n >= 1 && n <= cfg.backMax) {
          matrix[c][n]++;
        }
      }
    }
  }

  const lastBacks = normalizeBackList(historyList[0].back).map(Number);
  const mergedCounts = new Array(size).fill(0);
  let totalTransitions = 0;
  for (let a = 0; a < lastBacks.length; a++) {
    const row = matrix[lastBacks[a]];
    for (let j = 1; j <= cfg.backMax; j++) {
      mergedCounts[j] += row[j];
      totalTransitions += row[j];
    }
  }
  const denom = totalTransitions || 1;

  const candidates = [];
  for (let i = 1; i <= cfg.backMax; i++) {
    if (mergedCounts[i] > 0) {
      candidates.push({
        ball: i,
        label: padBall(i),
        count: mergedCounts[i],
        prob: ((mergedCounts[i] / denom) * 100).toFixed(1)
      });
    }
  }
  candidates.sort((a, b) => b.count - a.count);

  const picked = candidates.slice(0, cfg.backCount);
  const predictedText = picked.length
    ? picked
        .map((c) => c.label)
        .sort((a, b) => Number(a) - Number(b))
        .join(' ')
    : '--';
  const top = picked[0] || { count: 0, prob: '0.0' };

  return {
    lastBack: lastBacks.map(padBall).join(' '),
    predicted: predictedText,
    transitions: top.count,
    probability: top.prob,
    topCandidates: candidates.slice(0, 3)
  };
}

/**
 * 按权重执行无放回随机抽样（公共抽样算法）
 */
function weightedSampleWithoutReplacement(weightedPool, pickCount) {
  const pool = weightedPool.map((item) => ({
    ball: item.ball,
    weight: Math.max(0.05, Number(item.weight) || 0.05)
  }));
  const picked = [];

  while (picked.length < pickCount && pool.length > 0) {
    const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
    let r = Math.random() * totalWeight;
    let chosenIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].weight;
      if (r <= 0) {
        chosenIdx = i;
        break;
      }
    }
    picked.push(pool[chosenIdx].ball);
    pool.splice(chosenIdx, 1);
  }

  return picked.sort((a, b) => a - b);
}

/**
 * 智能随机选号（过滤历史上已出现过的完全重复组合，适配双色球与大乐透）
 */
function generateFilteredRandomTicket(historyList, lotteryType = 'ssq') {
  const cfg = getLotteryConfig(lotteryType);
  const historyKeys = getCachedHistoryKeySet(historyList, lotteryType);
  let front = [];
  let back = [];
  let attempts = 0;

  do {
    attempts++;
    const frontSet = new Set();
    while (frontSet.size < cfg.frontCount) {
      frontSet.add(getRandomInt(1, cfg.frontMax));
    }
    const backSet = new Set();
    while (backSet.size < cfg.backCount) {
      backSet.add(getRandomInt(1, cfg.backMax));
    }

    front = Array.from(frontSet).sort((a, b) => a - b).map(padBall);
    back = Array.from(backSet).sort((a, b) => a - b).map(padBall);
    if (attempts > 5000) break;
  } while (historyKeys.has(buildTicketKey(front, back)));

  return {
    lotteryType,
    front,
    back,
    attempts,
    metrics: calcTicketMetrics(front, lotteryType)
  };
}

/**
 * 轻量统计组合算法预测（同时支持双色球与超级大乐透）
 */
function predictBySimpleAlgorithm(historyList, strategy = 'balanced', lotteryType = 'ssq') {
  const cfg = getLotteryConfig(lotteryType);
  const frontStats = computeBallStats(historyList, 'front', lotteryType);
  const backStats = computeBallStats(historyList, 'back', lotteryType);
  const markov = analyzeBackMarkov(historyList, lotteryType);
  const historyKeys = getCachedHistoryKeySet(historyList, lotteryType);

  const markovBoostMap = {};
  (markov.topCandidates || []).forEach((c, idx) => {
    markovBoostMap[c.ball] = idx === 0 ? 0.45 : idx === 1 ? 0.25 : 0.15;
  });

  const frontPool = frontStats.items.map((item) => {
    const normFreq = item.count / frontStats.maxCount;
    const normRecent = item.recentCount / frontStats.maxRecentCount;
    const normOmit = Math.min(item.omit / Math.max(12, frontStats.maxOmit), 1);

    let weight = 1;
    if (strategy === 'hot') {
      weight = 0.25 + normRecent * 1.45 + normFreq * 0.6;
    } else if (strategy === 'cold') {
      weight = 0.2 + normOmit * 1.65 + (1 - normRecent) * 0.35;
    } else {
      weight = 0.2 + normFreq * 0.55 + normRecent * 0.45 + normOmit * 0.7;
    }
    return { ball: item.ball, weight };
  });

  const backPool = backStats.items.map((item) => {
    const normFreq = item.count / backStats.maxCount;
    const normRecent = item.recentCount / backStats.maxRecentCount;
    const normOmit = Math.min(item.omit / cfg.backOmitCap, 1);
    const markovBonus = markovBoostMap[item.ball] || 0;

    let weight = 1;
    if (strategy === 'hot') {
      weight = 0.2 + normRecent * 1.3 + normFreq * 0.6 + markovBonus;
    } else if (strategy === 'cold') {
      weight = 0.2 + normOmit * 1.6 + markovBonus * 0.4;
    } else {
      weight = 0.2 + normFreq * 0.6 + normOmit * 0.4 + markovBonus;
    }
    return { ball: item.ball, weight };
  });

  let bestFront = [];
  let bestBack = [];
  let bestMetrics = null;

  for (let attempt = 0; attempt < 120; attempt++) {
    const sampledFront = weightedSampleWithoutReplacement(frontPool, cfg.frontCount).map(padBall);
    const sampledBack = weightedSampleWithoutReplacement(backPool, cfg.backCount).map(padBall);
    const metrics = calcTicketMetrics(sampledFront, lotteryType);
    const isDup = historyKeys.has(buildTicketKey(sampledFront, sampledBack));

    bestFront = sampledFront;
    bestBack = sampledBack;
    bestMetrics = metrics;

    const coveredZones = metrics.zones.filter((z) => z > 0).length;
    const shapePass =
      metrics.sum >= cfg.sumRange[0] &&
      metrics.sum <= cfg.sumRange[1] &&
      metrics.odd >= cfg.oddRange[0] &&
      metrics.odd <= cfg.oddRange[1] &&
      metrics.big >= cfg.bigRange[0] &&
      metrics.big <= cfg.bigRange[1] &&
      coveredZones >= 2;

    if (!isDup && (shapePass || attempt >= 80)) {
      break;
    }
  }

  const strategyMeta = {
    balanced: {
      name: '均衡加权算法',
      desc: `综合${cfg.name}历史频次、近 50 期活跃度与当前遗漏值，并融合马尔可夫链${cfg.backLabel}转移权重及常见形态区间过滤。`
    },
    hot: {
      name: '热号趋势策略',
      desc: `优先提升${cfg.name}近 50 期高频活跃号码权重，顺应近期出号热度并自动过滤历史已开出组合。`
    },
    cold: {
      name: '冷号回补策略',
      desc: `重点加权${cfg.name}当前遗漏期数较长的冷门号码，博取统计均值回归并自动过滤历史重复组合。`
    }
  };

  const meta = strategyMeta[strategy] || strategyMeta.balanced;

  return {
    lotteryType,
    strategy,
    strategyName: meta.name,
    strategyDesc: meta.desc,
    front: bestFront,
    back: bestBack,
    metrics: bestMetrics
  };
}

module.exports = {
  computeBallStats,
  analyzeBackBalls,
  analyzeFrontBalls,
  analyzeBackMarkov,
  generateFilteredRandomTicket,
  predictBySimpleAlgorithm
};
