/**
 * 公共基础工具与彩种规则配置（双色球 / 超级大乐透统一抽离复用）
 */

const LOTTERY_CONFIG = {
  ssq: {
    key: 'ssq',
    name: '双色球',
    shortName: '双色球',
    frontLabel: '红球',
    backLabel: '蓝球',
    frontCount: 6,
    frontMax: 33,
    backCount: 1,
    backMax: 16,
    bigThreshold: 16,
    zoneBounds: [11, 22],
    sumRange: [70, 135],
    oddRange: [2, 4],
    bigRange: [2, 4],
    frontHighOmit: 10,
    backHighOmit: 15,
    backOmitCap: 50
  },
  dlt: {
    key: 'dlt',
    name: '超级大乐透',
    shortName: '大乐透',
    frontLabel: '前区',
    backLabel: '后区',
    frontCount: 5,
    frontMax: 35,
    backCount: 2,
    backMax: 12,
    bigThreshold: 17,
    zoneBounds: [12, 24],
    sumRange: [60, 125],
    oddRange: [1, 4],
    bigRange: [1, 4],
    frontHighOmit: 12,
    backHighOmit: 12,
    backOmitCap: 35
  }
};

function getLotteryConfig(lotteryType = 'ssq') {
  return LOTTERY_CONFIG[lotteryType] || LOTTERY_CONFIG.ssq;
}

/**
 * 数字补零为两位字符串
 */
function padBall(num) {
  return String(num).padStart(2, '0');
}

/**
 * 规范化后区号码为升序补零数组（兼容单蓝球字符串或双蓝球数组）
 */
function normalizeBackList(back) {
  const arr = Array.isArray(back)
    ? back
    : String(back || '')
        .split(/[,\s]+/)
        .filter(Boolean);
  return arr.map(padBall).sort((a, b) => Number(a) - Number(b));
}

/**
 * 清洗开奖日期中的星期括号
 */
function cleanDate(dateStr) {
  return String(dateStr || '').replace(/\([^)]*\)/g, '').trim();
}

/**
 * 生成 [min, max] 范围内的随机整数（含边界）
 */
function getRandomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * 将前区数组与后区数组格式化为统一组合键，用于 O(1) 历史排重
 */
function buildTicketKey(front, back) {
  const fronts = [...front].map(padBall).sort((a, b) => Number(a) - Number(b));
  const backs = normalizeBackList(back);
  return `${fronts.join(',')}|${backs.join(',')}`;
}

/**
 * 构建历史开奖组合集合（Set），加速重复校验
 */
function buildHistoryKeySet(historyList) {
  const keySet = new Set();
  for (let i = 0; i < historyList.length; i++) {
    const item = historyList[i];
    keySet.add(buildTicketKey(item.front, item.back));
  }
  return keySet;
}

/**
 * 计算单注前区号码的常见统计特征（适配双色球 6 红与大乐透 5 前区）
 */
function calcTicketMetrics(front, lotteryType = 'ssq') {
  const cfg = getLotteryConfig(lotteryType);
  const nums = front.map(Number).sort((a, b) => a - b);
  const totalCount = nums.length || cfg.frontCount;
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
    if (n % 2 !== 0) odd++;
    if (n > cfg.bigThreshold) big++;
    if (n <= cfg.zoneBounds[0]) zone1++;
    else if (n <= cfg.zoneBounds[1]) zone2++;
    else zone3++;
    if (i > 0 && nums[i] === nums[i - 1] + 1) serialCount++;
  }

  return {
    sum,
    odd,
    even: totalCount - odd,
    oddEvenText: `${odd}:${totalCount - odd}`,
    big,
    small: totalCount - big,
    bigSmallText: `${big}:${totalCount - big}`,
    zones: [zone1, zone2, zone3],
    zoneText: `${zone1}:${zone2}:${zone3}`,
    span: nums.length ? nums[nums.length - 1] - nums[0] : 0,
    serialCount
  };
}

/**
 * 格式化时间字符串
 */
function formatDateTime(date) {
  const d = date instanceof Date ? date : new Date();
  const y = d.getFullYear();
  const m = padBall(d.getMonth() + 1);
  const day = padBall(d.getDate());
  const h = padBall(d.getHours());
  const min = padBall(d.getMinutes());
  return `${y}-${m}-${day} ${h}:${min}`;
}

/**
 * 格式化彩票号码为便于复制的文本
 */
function formatTicketCopyText(front, back, lotteryType = 'ssq') {
  const cfg = getLotteryConfig(lotteryType);
  const backList = normalizeBackList(back);
  return `【${cfg.name}】${cfg.frontLabel}：${front.join(' ')} | ${cfg.backLabel}：${backList.join(' ')}`;
}

module.exports = {
  LOTTERY_CONFIG,
  getLotteryConfig,
  padBall,
  normalizeBackList,
  cleanDate,
  getRandomInt,
  buildTicketKey,
  buildHistoryKeySet,
  calcTicketMetrics,
  formatDateTime,
  formatTicketCopyText
};
