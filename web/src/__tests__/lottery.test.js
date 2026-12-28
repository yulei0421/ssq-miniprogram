import { describe, expect, it } from 'vitest';
import {
  buildHistoryUrl,
  buildPageLinks,
  computeBallInsight,
  computeDrawMetrics,
  computePresetRange,
  detectActivePreset,
  detectOverlapNumbers,
  formatWeekday,
  sortFrequencyEntries,
  validateFilters
} from '../lib/lottery.js';
import { resolveInitialRenderMode } from '../lib/renderSupport.js';

describe('公共数据与指标计算模块', () => {
  it('正确计算双色球真实期次结构指标', () => {
    const draw = {
      issue: '2026143',
      date: '2026-12-13',
      front: ['07', '15', '17', '21', '27', '30'],
      back: ['14']
    };
    const metrics = computeDrawMetrics(draw, 'ssq');
    expect(metrics.frontSum).toBe(117);
    expect(metrics.oddEvenText).toBe('5:1');
    expect(metrics.span).toBe(23);
    expect(metrics.consecutiveGroups).toBe(0);
    expect(metrics.bucketText).toBe('1 : 3 : 2');
    expect(metrics.backSummary).toBe('偶数 · 大号');
    expect(formatWeekday(draw.date)).toBe('周日');
  });

  it('正确计算大乐透真实期次结构指标与连号组数', () => {
    const draw = {
      issue: '26141',
      date: '2026-12-09',
      front: ['01', '02', '06', '18', '34'],
      back: ['08', '11']
    };
    const metrics = computeDrawMetrics(draw, 'dlt');
    expect(metrics.frontSum).toBe(61);
    expect(metrics.oddEvenText).toBe('1:4');
    expect(metrics.consecutiveGroups).toBe(1);
    expect(metrics.bucketText).toBe('3 : 1 : 1');
    expect(metrics.backSummary).toBe('和值 19 · 跨度 3');
  });

  it('基于最新收录日期准确推算快捷时段并校验筛选参数', () => {
    expect(computePresetRange('2026-12-13', 'all')).toEqual({ start: '', end: '' });
    expect(computePresetRange('2026-12-13', '90d')).toEqual({
      start: '2026-09-15',
      end: '2026-12-13'
    });
    expect(computePresetRange('2026-12-13', '1y')).toEqual({
      start: '2025-12-14',
      end: '2026-12-13'
    });

    expect(
      detectActivePreset({ issue: '', start: '2026-09-15', end: '2026-12-13' }, '2026-12-13')
    ).toBe('90d');
    expect(validateFilters({ issue: '2026', start: '2026-12-15', end: '2026-12-01' })).toContain(
      '开始日期不能晚于结束日期'
    );
    expect(validateFilters({ issue: 'abc', start: '', end: '' })).toContain('纯数字');
    expect(validateFilters({ issue: '2026', start: '2026-01-01', end: '2026-12-13' })).toBe('');
    expect(buildHistoryUrl('dlt', { issue: '261', start: '2026-01-01', end: '' }, 2)).toBe(
      '/api/history?type=dlt&page=2&issue=261&start=2026-01-01'
    );
  });

  it('准确检测重号、分页省略号、频次排序与联动统计排名', () => {
    const prev = {
      issue: '2026143',
      front: ['07', '15', '17', '21', '27', '30'],
      back: ['14']
    };
    const next = {
      issue: '2026142',
      front: ['01', '03', '05', '15', '21', '22'],
      back: ['08']
    };
    const overlap = detectOverlapNumbers(prev, next);
    expect([...overlap.front]).toEqual(['15', '21']);
    expect([...overlap.back]).toEqual([]);

    expect(buildPageLinks(1, 263)).toEqual([1, 2, 3, 4, 5, null, 263]);
    expect(buildPageLinks(10, 263)).toEqual([1, null, 9, 10, 11, null, 263]);

    const sorted = sortFrequencyEntries(
      [
        { number: '01', numericValue: 1, count: 10 },
        { number: '02', numericValue: 2, count: 25 },
        { number: '03', numericValue: 3, count: 25 }
      ],
      'count'
    );
    expect(sorted.map((x) => x.number)).toEqual(['02', '03', '01']);

    const insight = computeBallInsight({
      selectedBall: { zone: 'front', number: '03' },
      stats: {
        front: { label: '红球', count: 6, frequencies: [400, 410, 356, 410] },
        back: { label: '蓝球', count: 1, frequencies: [100] }
      },
      matched: 1000,
      focusedDraw: prev,
      rows: [prev, next],
      type: 'ssq'
    });
    expect(insight.hasStats).toBe(true);
    expect(insight.count).toBe(356);
    expect(insight.rate).toBe('35.6');
    expect(insight.rank).toBe(4);
    expect(insight.inFocusedDraw).toBe(false);
    expect(insight.matchedCountOnPage).toBe(1);
    expect(insight.matchedRowsOnPage[0].issue).toBe('2026142');
  });

  it('matched 为 0 时不计算虚构第 1 名，而是返回无统计状态', () => {
    const emptyInsight = computeBallInsight({
      selectedBall: { zone: 'front', number: '07' },
      stats: {
        front: { label: '红球', count: 6, frequencies: Array(33).fill(0) },
        back: { label: '蓝球', count: 1, frequencies: Array(16).fill(0) }
      },
      matched: 0,
      focusedDraw: {
        issue: '2026143',
        front: ['07', '15', '17', '21', '27', '30'],
        back: ['14']
      },
      rows: [],
      type: 'ssq'
    });
    expect(emptyInsight.hasStats).toBe(false);
    expect(emptyInsight.count).toBe(0);
    expect(emptyInsight.rate).toBeNull();
    expect(emptyInsight.rank).toBeNull();
  });

  it('正确处理无 WebGL 与 ?render=2d 的初始渲染模式决策', () => {
    expect(resolveInitialRenderMode({ webglSupported: true, search: '?render=2d' })).toEqual({
      mode: '2d',
      webglSupported: true,
      reason: 'url-2d'
    });
    expect(resolveInitialRenderMode({ webglSupported: false, search: '' })).toEqual({
      mode: '2d',
      webglSupported: false,
      reason: 'no-webgl'
    });
    expect(resolveInitialRenderMode({ webglSupported: true, search: '' })).toEqual({
      mode: '3d',
      webglSupported: true,
      reason: 'auto'
    });
  });
});
