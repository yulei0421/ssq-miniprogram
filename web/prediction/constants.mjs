/**
 * 彩票预测、分析与选号公共配置与纯计算辅助函数
 * 可直接被 Web 标准版、3D 新版或其他前端视图复用。
 */

export const LOTTERY_META = Object.freeze({
  ssq: Object.freeze({
    key: 'ssq',
    name: '双色球',
    shortName: '双色球',
    source: '中国福利彩票',
    frontLabel: '红球',
    backLabel: '蓝球',
    frontCount: 6,
    frontMax: 33,
    backCount: 1,
    backMax: 16,
    bigThreshold: 16,
    zoneBounds: Object.freeze([11, 22]),
    frontHighOmit: 10,
    backHighOmit: 15,
    backOmitCap: 50
  }),
  dlt: Object.freeze({
    key: 'dlt',
    name: '超级大乐透',
    shortName: '大乐透',
    source: '中国体育彩票',
    frontLabel: '前区',
    backLabel: '后区',
    frontCount: 5,
    frontMax: 35,
    backCount: 2,
    backMax: 12,
    bigThreshold: 17,
    zoneBounds: Object.freeze([12, 24]),
    frontHighOmit: 12,
    backHighOmit: 12,
    backOmitCap: 35
  })
});

export const LOTTERY_TYPES = Object.freeze(['ssq', 'dlt']);

export const VIEW_TABS = Object.freeze([
  Object.freeze({ key: 'pick', label: '智能选号', shortLabel: '选号' }),
  Object.freeze({ key: 'analysis', label: '走势分析', shortLabel: '走势' }),
  Object.freeze({ key: 'history', label: '历史开奖', shortLabel: '历史' })
]);

export const PREDICTION_STRATEGIES = Object.freeze([
  Object.freeze({
    key: 'balanced',
    label: '均衡加权',
    badge: '均衡加权模型',
    summary: '综合历史频次、近 50 期活跃度、遗漏周期与后区状态转移统计权重'
  }),
  Object.freeze({
    key: 'hot',
    label: '热号追击',
    badge: '热号趋势模型',
    summary: '侧重近 50 期高频活跃号码的统计分布，过滤历史已开出组合'
  }),
  Object.freeze({
    key: 'cold',
    label: '冷号回补',
    badge: '冷号回补模型',
    summary: '为当前遗漏期数较长的号码赋予更高权重，过滤历史已开出组合'
  })
]);

export const TREND_MODES = Object.freeze([
  Object.freeze({ key: 'all', label: '全部' }),
  Object.freeze({ key: 'red', label: '前区' }),
  Object.freeze({ key: 'blue', label: '后区' })
]);

export const COMPLIANCE_DISCLAIMER = Object.freeze({
  short: '历史统计不保证未来结果',
  full: '历史统计不保证未来结果。历史数据无法预测未来。彩票开奖为独立随机事件，本页所有走势、遗漏与统计模型推荐均基于已收录历史数据计算，仅供数据观察与学习参考，请理性对待。'
});

const STRATEGY_MAP = new Map(PREDICTION_STRATEGIES.map(item => [item.key, item]));

export function normalizeLotteryType(type) {
  return type === 'dlt' ? 'dlt' : 'ssq';
}

export function getLotteryMeta(type = 'ssq') {
  return LOTTERY_META[normalizeLotteryType(type)];
}

export function normalizeStrategyKey(strategy) {
  return STRATEGY_MAP.has(strategy) ? strategy : 'balanced';
}

export function getStrategyMeta(strategy = 'balanced') {
  return STRATEGY_MAP.get(normalizeStrategyKey(strategy));
}

export function normalizeTrendMode(mode) {
  return mode === 'red' || mode === 'blue' ? mode : 'all';
}

export function normalizeTabKey(tab) {
  return tab === 'analysis' || tab === 'history' ? tab : 'pick';
}

export function getTrendModesForLottery(type = 'ssq') {
  const meta = getLotteryMeta(type);
  return [
    { key: 'all', label: '全部' },
    { key: 'red', label: meta.frontLabel },
    { key: 'blue', label: meta.backLabel }
  ];
}

export function padBall(value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0) return '';
  return String(num).padStart(2, '0');
}

/**
 * 将任意号码输入规范化为去重升序的两位字符串数组。
 * 若传入 max，会过滤越界值，绝不补造号码。
 */
export function normalizeBallList(input, max = 99) {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[,\s|]+/).filter(Boolean)
      : typeof input === 'number'
        ? [input]
        : [];

  const unique = new Set();
  for (const item of rawList) {
    const num = Number(String(item).trim());
    if (Number.isInteger(num) && num >= 1 && num <= max) {
      unique.add(num);
    }
  }
  return Array.from(unique)
    .sort((a, b) => a - b)
    .map(padBall);
}

export function buildTicketKey(front, back) {
  const frontPart = normalizeBallList(front).join(',');
  const backPart = normalizeBallList(back).join(',');
  return `${frontPart}|${backPart}`;
}

export function createPlaceholderSlots(type = 'ssq') {
  const meta = getLotteryMeta(type);
  return {
    front: Array.from({ length: meta.frontCount }, (_, idx) => ({ id: `f-${idx}`, label: '?' })),
    back: Array.from({ length: meta.backCount }, (_, idx) => ({ id: `b-${idx}`, label: '?' }))
  };
}

/**
 * 根据前区真实号码确定性计算形态统计特征（和值、奇偶、大小、三区、跨度、连号）。
 */
export function calcTicketMetrics(front, type = 'ssq') {
  const meta = getLotteryMeta(type);
  const nums = normalizeBallList(front, meta.frontMax).map(Number);
  const count = nums.length;
  let sum = 0;
  let odd = 0;
  let big = 0;
  let zone1 = 0;
  let zone2 = 0;
  let zone3 = 0;
  let serialCount = 0;

  for (let i = 0; i < nums.length; i++) {
    const n = nums[i];
    sum += n;
    if (n % 2 !== 0) odd += 1;
    if (n > meta.bigThreshold) big += 1;
    if (n <= meta.zoneBounds[0]) zone1 += 1;
    else if (n <= meta.zoneBounds[1]) zone2 += 1;
    else zone3 += 1;
    if (i > 0 && nums[i] === nums[i - 1] + 1) serialCount += 1;
  }

  return {
    sum,
    odd,
    even: count - odd,
    oddEvenText: `${odd}:${count - odd}`,
    big,
    small: count - big,
    bigSmallText: `${big}:${count - big}`,
    zones: [zone1, zone2, zone3],
    zoneText: `${zone1}:${zone2}:${zone3}`,
    span: count ? nums[count - 1] - nums[0] : 0,
    serialCount
  };
}

export function formatTicketCopyText(front, back, type = 'ssq') {
  const meta = getLotteryMeta(type);
  const frontList = normalizeBallList(front, meta.frontMax);
  const backList = normalizeBallList(back, meta.backMax);
  return `【${meta.name}】${meta.frontLabel}：${frontList.join(' ')} | ${meta.backLabel}：${backList.join(' ')}`;
}

export function formatCount(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toLocaleString('zh-CN') : '--';
}

export function formatSourceLabel(source) {
  if (source === 'random') return '随机排重';
  return getStrategyMeta(source).label;
}
