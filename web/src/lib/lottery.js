export const EMPTY_FILTERS = Object.freeze({
  issue: '',
  start: '',
  end: ''
});

export const PRESET_OPTIONS = Object.freeze([
  { key: 'all', label: '全部历史' },
  { key: '90d', label: '近 90 天', days: 90 },
  { key: '1y', label: '近 1 年', days: 365 }
]);

export const LOTTERY_META = Object.freeze({
  ssq: {
    type: 'ssq',
    name: '双色球',
    subtitle: '中国福利彩票 · 6红 + 1蓝',
    authority: '中国福利彩票发行管理中心',
    scheduleText: '每周二、周四、周日开奖',
    front: {
      zone: 'front',
      label: '红球',
      count: 6,
      max: 33,
      color: '#DF2F3E',
      deepColor: '#A91926',
      glowColor: '#FF6673',
      textOnLight: '#B61E2C',
      midPoint: 17,
      buckets: [
        { label: '01-11', min: 1, max: 11 },
        { label: '12-22', min: 12, max: 22 },
        { label: '23-33', min: 23, max: 33 }
      ]
    },
    back: {
      zone: 'back',
      label: '蓝球',
      count: 1,
      max: 16,
      color: '#1E6BF1',
      deepColor: '#1249AE',
      glowColor: '#6EA4FF',
      textOnLight: '#134EB6',
      midPoint: 8
    }
  },
  dlt: {
    type: 'dlt',
    name: '大乐透',
    subtitle: '中国体育彩票 · 5前区 + 2后区',
    authority: '国家体育总局体育彩票管理中心',
    scheduleText: '每周一、周三、周六开奖',
    front: {
      zone: 'front',
      label: '前区',
      count: 5,
      max: 35,
      color: '#1F5FE0',
      deepColor: '#1342A3',
      glowColor: '#689CFF',
      textOnLight: '#1449B5',
      midPoint: 18,
      buckets: [
        { label: '01-12', min: 1, max: 12 },
        { label: '13-24', min: 13, max: 24 },
        { label: '25-35', min: 25, max: 35 }
      ]
    },
    back: {
      zone: 'back',
      label: '后区',
      count: 2,
      max: 12,
      color: '#D9820B',
      deepColor: '#945400',
      glowColor: '#F6B853',
      textOnLight: '#945400',
      midPoint: 6
    }
  }
});

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function padNumber(value) {
  return String(value).padStart(2, '0');
}

export function getLotteryMeta(type) {
  return LOTTERY_META[type] || LOTTERY_META.ssq;
}

export function getZoneLabel(type, zone) {
  const meta = getLotteryMeta(type);
  return zone === 'back' ? meta.back.label : meta.front.label;
}

export function isSameSelectedBall(a, b) {
  if (!a || !b) return false;
  return a.zone === b.zone && a.number === b.number;
}

export function formatBallLabel(ball, type) {
  if (!ball) return '';
  return `${getZoneLabel(type, ball.zone)} ${ball.number}`;
}

export function hasBallInDraw(draw, ball) {
  if (!draw || !ball) return false;
  const list = ball.zone === 'back' ? draw.back : draw.front;
  return Array.isArray(list) && list.includes(ball.number);
}

export function parseUtcDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const date = new Date(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateStr) {
    return null;
  }
  return date;
}

export function formatWeekday(dateStr) {
  const date = parseUtcDate(dateStr);
  if (!date) return '';
  return WEEKDAYS[date.getUTCDay()];
}

export function shiftDateByDays(dateStr, deltaDays) {
  const date = parseUtcDate(dateStr);
  if (!date) return '';
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return date.toISOString().slice(0, 10);
}

export function computePresetRange(latestDate, presetKey) {
  if (presetKey === 'all' || !latestDate) {
    return { start: '', end: '' };
  }
  const preset = PRESET_OPTIONS.find((item) => item.key === presetKey);
  if (!preset || !preset.days) {
    return { start: '', end: '' };
  }
  return {
    start: shiftDateByDays(latestDate, -(preset.days - 1)),
    end: latestDate
  };
}

export function detectActivePreset(filters, latestDate) {
  if (filters.issue.trim()) return '';
  if (!filters.start && !filters.end) return 'all';
  if (!latestDate) return '';
  for (const preset of PRESET_OPTIONS) {
    if (preset.key === 'all') continue;
    const expected = computePresetRange(latestDate, preset.key);
    if (filters.start === expected.start && filters.end === expected.end) {
      return preset.key;
    }
  }
  return '';
}

export function validateFilters({ issue = '', start = '', end = '' }) {
  const cleanIssue = issue.trim();
  if (!/^\d*$/.test(cleanIssue)) {
    return '期号仅支持输入纯数字（可输入期号前缀）';
  }
  if (start && !parseUtcDate(start)) {
    return '开始日期格式无效，请选择有效日期';
  }
  if (end && !parseUtcDate(end)) {
    return '结束日期格式无效，请选择有效日期';
  }
  if (start && end && start > end) {
    return '开始日期不能晚于结束日期，请调整后再查询';
  }
  return '';
}

export function buildHistoryUrl(type, filters = EMPTY_FILTERS, page = 1) {
  const params = new URLSearchParams({
    type,
    page: String(Math.max(1, Number(page) || 1))
  });
  const issue = (filters.issue || '').trim();
  if (issue) params.set('issue', issue);
  if (filters.start) params.set('start', filters.start);
  if (filters.end) params.set('end', filters.end);
  return `/api/history?${params.toString()}`;
}

export function buildPageLinks(page, pages) {
  if (!pages || pages <= 1) return pages === 1 ? [1] : [];
  if (pages <= 7) {
    return Array.from({ length: pages }, (_, idx) => idx + 1);
  }
  if (page <= 4) {
    return [1, 2, 3, 4, 5, null, pages];
  }
  if (page >= pages - 3) {
    return [1, null, pages - 4, pages - 3, pages - 2, pages - 1, pages];
  }
  return [1, null, page - 1, page, page + 1, null, pages];
}

export function computeDrawMetrics(draw, type) {
  if (!draw || !Array.isArray(draw.front) || !Array.isArray(draw.back)) {
    return null;
  }
  const meta = getLotteryMeta(type);
  const frontNums = draw.front.map(Number).sort((a, b) => a - b);
  const backNums = draw.back.map(Number).sort((a, b) => a - b);

  const frontSum = frontNums.reduce((acc, n) => acc + n, 0);
  const oddCount = frontNums.filter((n) => n % 2 === 1).length;
  const evenCount = frontNums.length - oddCount;
  const span = frontNums.length >= 2 ? frontNums[frontNums.length - 1] - frontNums[0] : 0;

  let consecutiveGroups = 0;
  let inRun = false;
  for (let i = 1; i < frontNums.length; i += 1) {
    if (frontNums[i] - frontNums[i - 1] === 1) {
      if (!inRun) {
        consecutiveGroups += 1;
        inRun = true;
      }
    } else {
      inRun = false;
    }
  }

  const bucketCounts = meta.front.buckets.map((bucket) => ({
    label: bucket.label,
    count: frontNums.filter((n) => n >= bucket.min && n <= bucket.max).length
  }));

  const backSummary =
    backNums.length === 1
      ? `${backNums[0] % 2 === 1 ? '奇数' : '偶数'} · ${backNums[0] > meta.back.midPoint ? '大号' : '小号'}`
      : `和值 ${backNums.reduce((acc, n) => acc + n, 0)} · 跨度 ${backNums[backNums.length - 1] - backNums[0]}`;

  return {
    frontSum,
    oddEvenText: `${oddCount}:${evenCount}`,
    oddCount,
    evenCount,
    span,
    consecutiveGroups,
    bucketCounts,
    bucketText: bucketCounts.map((b) => b.count).join(' : '),
    backSummary
  };
}

export function detectOverlapNumbers(prevDraw, nextDraw) {
  const result = {
    front: new Set(),
    back: new Set()
  };
  if (!prevDraw || !nextDraw || prevDraw.issue === nextDraw.issue) {
    return result;
  }
  const prevFront = new Set(prevDraw.front || []);
  const prevBack = new Set(prevDraw.back || []);
  for (const num of nextDraw.front || []) {
    if (prevFront.has(num)) result.front.add(num);
  }
  for (const num of nextDraw.back || []) {
    if (prevBack.has(num)) result.back.add(num);
  }
  return result;
}

export function buildFrequencyEntries(frequencies = []) {
  return frequencies.map((count, index) => ({
    number: padNumber(index + 1),
    numericValue: index + 1,
    count: Number(count) || 0
  }));
}

export function sortFrequencyEntries(entries, sortBy) {
  const copied = [...entries];
  if (sortBy === 'count') {
    copied.sort((a, b) => b.count - a.count || a.numericValue - b.numericValue);
  } else {
    copied.sort((a, b) => a.numericValue - b.numericValue);
  }
  return copied;
}

export function computeBallInsight({
  selectedBall,
  stats,
  matched = 0,
  focusedDraw,
  rows = [],
  type = 'ssq'
}) {
  if (!selectedBall || !stats) return null;
  const zoneStats = stats[selectedBall.zone];
  const frequencies = zoneStats?.frequencies || [];
  const ballIndex = Number(selectedBall.number) - 1;
  if (ballIndex < 0 || ballIndex >= frequencies.length) return null;

  const hasStats = matched > 0;
  const count = hasStats ? Number(frequencies[ballIndex]) || 0 : 0;
  const rate = hasStats ? ((count / matched) * 100).toFixed(1) : null;
  const higherCount = hasStats
    ? frequencies.filter((value) => Number(value) > count).length
    : 0;
  const rank = hasStats ? higherCount + 1 : null;
  const totalInZone = frequencies.length;
  const inFocusedDraw = hasBallInDraw(focusedDraw, selectedBall);
  const matchedRowsOnPage = rows.filter((row) => hasBallInDraw(row, selectedBall));

  return {
    ball: selectedBall,
    label: formatBallLabel(selectedBall, type),
    zoneLabel: getZoneLabel(type, selectedBall.zone),
    hasStats,
    count,
    matched,
    rate,
    rank,
    totalInZone,
    inFocusedDraw,
    matchedRowsOnPage,
    matchedCountOnPage: matchedRowsOnPage.length,
    pageRowCount: rows.length
  };
}
