// 旧导出名指向工作台实际使用的查询、校验和分页逻辑。
export {
  EMPTY_FILTERS as emptyFilters,
  buildHistoryUrl as historyUrl,
  validateFilters as filterError,
  buildPageLinks as pageLinks
} from './src/lib/lottery.js';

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
