/**
 * 公共基础工具模块（统一抽离复用，避免重复实现）
 */

/**
 * 数字补零为两位字符串
 * @param {number|string} num
 * @returns {string}
 */
function padBall(num) {
  return String(num).padStart(2, '0');
}

/**
 * 清洗开奖日期中的星期括号，如 "2025-12-14(日)" -> "2025-12-14"
 * @param {string} dateStr
 * @returns {string}
 */
function cleanDate(dateStr) {
  return String(dateStr || '').replace(/\([^)]*\)/g, '').trim();
}

/**
 * 生成 [min, max] 范围内的随机整数（含边界）
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function getRandomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * 将红球数组与蓝球格式化为统一组合键，用于 O(1) 历史排重
 * @param {Array<string|number>} front
 * @param {string|number} back
 * @returns {string}
 */
function buildTicketKey(front, back) {
  const reds = [...front].map(padBall).sort((a, b) => Number(a) - Number(b));
  return `${reds.join(',')}|${padBall(back)}`;
}

/**
 * 构建历史开奖组合集合（Set），加速重复校验
 * @param {Array} historyList
 * @returns {Set<string>}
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
 * 计算单注双色球的常见统计特征（和值、奇偶比、大小比、三区比、跨度、连号数）
 * @param {Array<string|number>} front
 * @returns {Object}
 */
function calcTicketMetrics(front) {
  const nums = front.map(Number).sort((a, b) => a - b);
  let sum = 0;
  let odd = 0;
  let big = 0;
  let zone1 = 0; // 01-11
  let zone2 = 0; // 12-22
  let zone3 = 0; // 23-33
  let serialCount = 0;

  for (let i = 0; i < nums.length; i++) {
    const n = nums[i];
    sum += n;
    if (n % 2 !== 0) odd++;
    if (n > 16) big++;
    if (n <= 11) zone1++;
    else if (n <= 22) zone2++;
    else zone3++;
    if (i > 0 && nums[i] === nums[i - 1] + 1) serialCount++;
  }

  return {
    sum,
    odd,
    even: 6 - odd,
    oddEvenText: `${odd}:${6 - odd}`,
    big,
    small: 6 - big,
    bigSmallText: `${big}:${6 - big}`,
    zones: [zone1, zone2, zone3],
    zoneText: `${zone1}:${zone2}:${zone3}`,
    span: nums.length ? nums[nums.length - 1] - nums[0] : 0,
    serialCount
  };
}

/**
 * 格式化时间字符串（用于展示上次同步时间）
 * @param {Date} date
 * @returns {string}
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
 * @param {Array<string>} front
 * @param {string} back
 * @returns {string}
 */
function formatTicketCopyText(front, back) {
  return `红球：${front.join(' ')} | 蓝球：${back}`;
}

module.exports = {
  padBall,
  cleanDate,
  getRandomInt,
  buildTicketKey,
  buildHistoryKeySet,
  calcTicketMetrics,
  formatDateTime,
  formatTicketCopyText
};
