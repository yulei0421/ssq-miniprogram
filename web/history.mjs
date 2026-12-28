export const emptyFilters = { issue: '', start: '', end: '' };

export function historyUrl(type, { issue, start, end }, page) {
  const params = new URLSearchParams({ type, page });
  if (issue.trim()) params.set('issue', issue.trim());
  if (start) params.set('start', start);
  if (end) params.set('end', end);
  return '/api/history?' + params;
}

export function filterError({ issue, start, end }) {
  if (!/^\d*$/.test(issue.trim())) return '期号只能输入数字';
  if (start && end && start > end) return '开始日期不能晚于结束日期';
  return '';
}

// 始终保留首尾页，当前页附近允许直接跳转。
export function pageLinks(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, null, pages];
  if (page >= pages - 3) return [1, null, pages - 4, pages - 3, pages - 2, pages - 1, pages];
  return [1, null, page - 1, page, page + 1, null, pages];
}

// 刻度从零起算。少量匹配时按整数标注，避免出现半次等无意义的刻度。
export function axisTicks(max) {
  const target = Math.max(1, max / 4);
  const unit = 10 ** Math.floor(Math.log10(target));
  const step = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
    .map(n => n * unit)
    .find(n => Number.isInteger(n) && n >= target);
  const intervals = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: intervals + 1 }, (_, i) => i * step);
}
