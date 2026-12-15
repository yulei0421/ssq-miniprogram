const {
  padBall,
  getRandomInt,
  buildTicketKey,
  buildHistoryKeySet,
  calcTicketMetrics
} = require('./common');

const RECENT_WINDOW = 50;

/**
 * 统一统计红球或蓝球的全局频次、近 N 期频次与当前遗漏期数（公共统计函数）
 * @param {Array} historyList 按期号降序排列（index 0 为最新一期）
 * @param {'red'|'blue'} ballType
 * @returns {{items: Array, maxCount: number, maxRecentCount: number, maxOmit: number}}
 */
function computeBallStats(historyList, ballType) {
  const maxNum = ballType === 'red' ? 33 : 16;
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
    const nums = ballType === 'red' ? draw.front.map(Number) : [Number(draw.back)];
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
    item.isHighOmit = ballType === 'blue' ? item.omit > 15 : item.omit > 10;
  });

  return { items, maxCount, maxRecentCount, maxOmit };
}

/**
 * 蓝球深度分析（复刻并增强原网页逻辑：热号、遗漏之王、综合加权推荐 + 推荐理由）
 * @param {Array} historyList
 */
function analyzeBlueBalls(historyList) {
  if (!historyList || historyList.length === 0) {
    return null;
  }

  const { items, maxCount } = computeBallStats(historyList, 'blue');
  let hotItem = items[0];
  let coldItem = items[0];

  const scored = items.map((item) => {
    if (item.count > hotItem.count) hotItem = item;
    if (item.omit > coldItem.omit) coldItem = item;

    const normProb = item.count / maxCount;
    const normOmit = Math.min(item.omit / 50, 1);
    const score = normProb * 0.6 + normOmit * 0.4;
    return { ...item, score };
  });

  const sortedByScore = [...scored].sort((a, b) => b.score - a.score);
  const best = sortedByScore[0];
  const probWeight = (best.count / maxCount) * 0.6;
  const omitWeight = Math.min(best.omit / 50, 1) * 0.4;

  let reason = '';
  if (probWeight > omitWeight * 1.5) {
    reason = `该号码属于【高频热码】，历史累计出现 ${best.count} 次（近 50 期出现 ${best.recentCount} 次），活跃惯性显著，在综合加权评分中排名第一。`;
  } else if (omitWeight > probWeight * 1.5) {
    reason = `该号码属于【长遗漏回补型】，已连续 ${best.omit} 期未出，遗漏指标处于高位，统计回补权重突出。`;
  } else {
    reason = `该号码属于【均衡潜力型】，在出现频次（${best.count} 次）与当前遗漏（${best.omit} 期）之间达到平衡点，综合得分最高。`;
  }

  return {
    hotBall: hotItem.label,
    hotCount: hotItem.count,
    coldBall: coldItem.label,
    coldOmit: coldItem.omit,
    recommendedBall: best.label,
    recommendedScore: (best.score * 100).toFixed(1),
    reason,
    gridList: items
  };
}

/**
 * 红球冷热榜单统计（供走势分析页展示）
 * @param {Array} historyList
 */
function analyzeRedBalls(historyList) {
  if (!historyList || historyList.length === 0) {
    return { hotList: [], coldList: [] };
  }
  const { items } = computeBallStats(historyList, 'red');
  const hotList = [...items]
    .sort((a, b) => b.recentCount - a.recentCount || b.count - a.count)
    .slice(0, 6);
  const coldList = [...items]
    .sort((a, b) => b.omit - a.omit || a.count - b.count)
    .slice(0, 6);

  return { hotList, coldList };
}

/**
 * 马尔可夫链状态转移预测（复刻原网页：根据最新一期蓝球预测下期最常衔接的蓝球）
 * @param {Array} historyList
 */
function analyzeBlueMarkov(historyList) {
  if (!historyList || historyList.length < 2) {
    return { lastBlue: '--', predicted: '--', transitions: 0, probability: '0.0', topCandidates: [] };
  }

  const matrix = Array.from({ length: 17 }, () => new Array(17).fill(0));
  for (let i = historyList.length - 1; i > 0; i--) {
    const current = Number(historyList[i].back);
    const next = Number(historyList[i - 1].back);
    if (current >= 1 && current <= 16 && next >= 1 && next <= 16) {
      matrix[current][next]++;
    }
  }

  const lastBlue = Number(historyList[0].back);
  const row = matrix[lastBlue];
  const rowTotal = row.reduce((acc, v) => acc + v, 0) || 1;

  const candidates = [];
  for (let i = 1; i <= 16; i++) {
    if (row[i] > 0) {
      candidates.push({
        ball: i,
        label: padBall(i),
        count: row[i],
        prob: ((row[i] / rowTotal) * 100).toFixed(1)
      });
    }
  }
  candidates.sort((a, b) => b.count - a.count);
  const top = candidates[0] || { label: '--', count: 0, prob: '0.0' };

  return {
    lastBlue: padBall(lastBlue),
    predicted: top.label,
    transitions: top.count,
    probability: top.prob,
    topCandidates: candidates.slice(0, 3)
  };
}

/**
 * 按权重执行无放回随机抽样（公共抽样算法）
 * @param {Array<{ball: number, weight: number}>} weightedPool
 * @param {number} pickCount
 * @returns {Array<number>}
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
 * 智能随机选号（过滤历史上已出现过的完全重复组合）
 * @param {Array} historyList
 */
function generateFilteredRandomTicket(historyList) {
  const historyKeys = buildHistoryKeySet(historyList);
  let front = [];
  let back = '01';
  let attempts = 0;

  do {
    attempts++;
    const set = new Set();
    while (set.size < 6) {
      set.add(getRandomInt(1, 33));
    }
    front = Array.from(set).sort((a, b) => a - b).map(padBall);
    back = padBall(getRandomInt(1, 16));
    if (attempts > 5000) break;
  } while (historyKeys.has(buildTicketKey(front, back)));

  return {
    front,
    back,
    attempts,
    metrics: calcTicketMetrics(front)
  };
}

/**
 * 轻量统计组合算法预测（替代原项目的 TensorFlow 残差网络）
 * 支持三种可解释策略：
 * - balanced: 均衡加权（历史频次 + 近期热度 + 遗漏回补 + 和值/奇偶/大小/三区形态过滤）
 * - hot: 热号追击（侧重近 50 期高频活跃号）
 * - cold: 冷号回补（侧重高遗漏期数号码）
 *
 * @param {Array} historyList
 * @param {'balanced'|'hot'|'cold'} strategy
 */
function predictBySimpleAlgorithm(historyList, strategy = 'balanced') {
  const redStats = computeBallStats(historyList, 'red');
  const blueStats = computeBallStats(historyList, 'blue');
  const markov = analyzeBlueMarkov(historyList);
  const historyKeys = buildHistoryKeySet(historyList);

  const markovBoostMap = {};
  (markov.topCandidates || []).forEach((c, idx) => {
    markovBoostMap[c.ball] = idx === 0 ? 0.45 : idx === 1 ? 0.25 : 0.15;
  });

  // 构建红球权重池
  const redPool = redStats.items.map((item) => {
    const normFreq = item.count / redStats.maxCount;
    const normRecent = item.recentCount / redStats.maxRecentCount;
    const normOmit = Math.min(item.omit / Math.max(12, redStats.maxOmit), 1);

    let weight = 1;
    if (strategy === 'hot') {
      weight = 0.25 + normRecent * 1.45 + normFreq * 0.6;
    } else if (strategy === 'cold') {
      weight = 0.2 + normOmit * 1.65 + (1 - normRecent) * 0.35;
    } else {
      // balanced 综合加权
      weight = 0.2 + normFreq * 0.55 + normRecent * 0.45 + normOmit * 0.7;
    }
    return { ball: item.ball, weight };
  });

  // 构建蓝球权重池（融合马尔可夫链状态转移加成）
  const bluePool = blueStats.items.map((item) => {
    const normFreq = item.count / blueStats.maxCount;
    const normRecent = item.recentCount / blueStats.maxRecentCount;
    const normOmit = Math.min(item.omit / 50, 1);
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

  // 采样并进行形态学常见区间过滤（和值 70~135、奇偶 2:4~4:2、大小 2:4~4:2、至少覆盖 2 个三分区、排除历史重复）
  let bestFront = [];
  let bestBack = '01';
  let bestMetrics = null;

  for (let attempt = 0; attempt < 120; attempt++) {
    const sampledReds = weightedSampleWithoutReplacement(redPool, 6).map(padBall);
    const sampledBlue = padBall(weightedSampleWithoutReplacement(bluePool, 1)[0]);
    const metrics = calcTicketMetrics(sampledReds);
    const isDup = historyKeys.has(buildTicketKey(sampledReds, sampledBlue));

    bestFront = sampledReds;
    bestBack = sampledBlue;
    bestMetrics = metrics;

    const coveredZones = metrics.zones.filter((z) => z > 0).length;
    const shapePass =
      metrics.sum >= 70 &&
      metrics.sum <= 135 &&
      metrics.odd >= 2 &&
      metrics.odd <= 4 &&
      metrics.big >= 2 &&
      metrics.big <= 4 &&
      coveredZones >= 2;

    if (!isDup && (shapePass || attempt >= 80)) {
      break;
    }
  }

  const strategyMeta = {
    balanced: {
      name: '均衡加权算法',
      desc: '综合历史频次、近 50 期活跃度与当前遗漏值，并结合马尔可夫链蓝球转移权重与常见形态区间过滤。'
    },
    hot: {
      name: '热号趋势策略',
      desc: '优先提升近 50 期高频活跃红蓝球权重，顺应近期出号热度并自动过滤历史已开出组合。'
    },
    cold: {
      name: '冷号回补策略',
      desc: '重点加权当前遗漏期数较长的冷门号码，博取统计均值回归并自动过滤历史重复组合。'
    }
  };

  const meta = strategyMeta[strategy] || strategyMeta.balanced;

  return {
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
  analyzeBlueBalls,
  analyzeRedBalls,
  analyzeBlueMarkov,
  generateFilteredRandomTicket,
  predictBySimpleAlgorithm
};
