import test from 'node:test';
import assert from 'node:assert/strict';
import { axisTicks, emptyFilters, filterError, historyUrl, pageLinks } from './history.mjs';

test('查询保留前导零、日期两端与分页，清空后不发送空参数', () => {
  const filters = { issue: ' 0100 ', start: '2026-01-01', end: '2026-01-02' };
  const params = new URL(historyUrl('dlt', filters, 2), 'http://localhost').searchParams;
  assert.deepEqual(Object.fromEntries(params), { type: 'dlt', page: '2', ...filters, issue: '0100' });
  assert.equal(historyUrl('ssq', emptyFilters, 1), '/api/history?type=ssq&page=1');
});

test('允许单边日期或同一天，拒绝倒序日期及非数字期号', () => {
  const start = '2026-12-01';
  assert.equal(filterError({ ...emptyFilters, start }), '');
  assert.equal(filterError({ ...emptyFilters, end: start }), '');
  assert.equal(filterError({ issue: '00', start, end: start }), '');
  assert.ok(filterError({ issue: '', start, end: '2026-11-30' }));
  assert.ok(filterError({ ...emptyFilters, issue: '12a' }));
});

test('页码窗口包含当前页和首尾页，不产生零页或重复页码', () => {
  assert.deepEqual(pageLinks(0, 0), []);
  for (const pages of [1, 7, 8, 125, 263]) {
    for (let i = 1; i <= pages; i++) {
      const links = pageLinks(i, pages).filter(n => n !== null);
      assert.equal(links[0], 1);
      assert.equal(links.at(-1), pages);
      assert.ok(links.includes(i));
      assert.ok(links.slice(1).every((n, j) => n > links[j]));
    }
  }
});

test('图表刻度是等距整数，单期和全零也有非零上界', () => {
  for (const max of [0, 1, 2, 3, 5, 7, 33, 48, 149, 194, 433, 2101]) {
    const ticks = axisTicks(max);
    assert.equal(ticks[0], 0);
    assert.ok(ticks.at(-1) >= max && ticks.at(-1) > 0);
    assert.ok(ticks.length <= 5);
    assert.ok(ticks.every((value, i) => Number.isInteger(value) && value === ticks[1] * i));
  }
});
