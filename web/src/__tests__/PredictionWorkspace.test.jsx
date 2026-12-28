import React, { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { AnalysisWorkspace, PickWorkspace } from '../components/PredictionWorkspace.jsx';
import { formatSourceLabel, loadSavedTickets } from '../../prediction/index.mjs';

const { predict } = createRequire(import.meta.url)('../../server.js');
let requests;

beforeEach(() => {
  localStorage.clear();
  requests = [];
  // 故意不响应 AbortSignal，确保即便旧响应最终到达也无法覆盖新结果。
  vi.stubGlobal('fetch', url => new Promise(resolve => {
    const params = Object.fromEntries(new URL(url, 'http://localhost').searchParams);
    const { type, mode, strategy = 'balanced', trendCount = '20' } = params;
    const body = predict(type, { mode, strategy, trendCount: Number(trendCount) });
    requests.push({ mode, body, finish: (status = 200, payload = body) =>
      act(async () => resolve(new Response(JSON.stringify(payload), { status }))) });
  }));
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

function Picks({ type, onPreview }) {
  const [activeStrategy, setActiveStrategy] = useState('balanced');
  return <PickWorkspace preferences={{ activeLottery: type, activeStrategy, setActiveStrategy }}
    onPreview={onPreview} onResetPreview={() => {}} />;
}

const finalRequest = () => requests.at(-1);
const click = (parent, name) => fireEvent.click(within(parent).getByRole('button', { name }));

for (const type of ['ssq', 'dlt']) {
  it(type + '：推荐和随机独立加载，策略等待、失败、迟到时不可误复制、预览或入篮', async () => {
    const preview = vi.fn();
    const copy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: copy }, configurable: true });
    render(<Picks type={type} onPreview={preview} />);
    const random = screen.getByRole('region', { name: '智能随机选号' });
    const strategy = screen.getByRole('region', { name: '统计模型算法推荐' });
    const basket = screen.getByRole('region', { name: '本地选号篮' });
    const unavailable = () => {
      expect(within(strategy).queryByRole('button', { name: /复制|入篮|加入选号篮|舞台预览/ })).toBeNull();
      expect(strategy.querySelector('.pred-result-box')).toBeNull();
    };
    await requests.find(r => r.mode === 'predict').finish();
    await requests.find(r => r.mode === 'random').finish();
    click(strategy, /热号/);
    unavailable();
    click(random, /加入选号篮/);
    expect(loadSavedTickets(type)[0].source).toBe('random');
    await finalRequest().finish(500);
    unavailable();
    click(strategy, /重试/);
    await finalRequest().finish(200, requests.find(r => r.mode === 'predict').body);
    expect(within(strategy).getByRole('alert')).toBeInTheDocument();
    unavailable();
    click(strategy, /重试/);
    const stale = finalRequest();
    click(strategy, /冷号/);
    await finalRequest().finish();
    await stale.finish();
    const ticket = finalRequest().body.prediction;
    click(strategy, /复制/);
    expect(copy).toHaveBeenCalledWith(ticket.copyText);
    click(strategy, /舞台预览/);
    expect(preview).toHaveBeenCalledWith(expect.objectContaining({ sourceKey: 'cold', front: ticket.front, back: ticket.back }));
    click(strategy, /加入选号篮/);
    expect(loadSavedTickets(type)[0]).toMatchObject({ source: 'cold', front: ticket.front, back: ticket.back });
    expect(basket).toHaveTextContent(formatSourceLabel('cold'));
    click(strategy, /已入篮/);
    expect(loadSavedTickets(type)).toHaveLength(2);
    click(basket, /清空全部/);
    expect(loadSavedTickets(type)).toHaveLength(0);
    expect(loadSavedTickets(type === 'ssq' ? 'dlt' : 'ssq')).toHaveLength(0);
    click(strategy, /重新计算/);
    unavailable();
    await finalRequest().finish(503);
    unavailable();
    click(random, /换一组/);
    expect(within(random).queryByRole('button', { name: /复制|入篮|舞台预览/ })).toBeNull();
    await finalRequest().finish(500);
    click(random, /重试/);
    await finalRequest().finish();
    expect(within(random).getByRole('button', { name: /复制/ })).toBeEnabled();
  });

  it(type + '：20 切 50 期隐藏旧图，失败和残缺包可重试，迟到的 30 期不覆盖新图', async () => {
    render(<AnalysisWorkspace preferences={{ activeLottery: type, chartMode: 'all' }} />);
    const chart = document.querySelector('.pred-view');
    const count = () => chart.querySelectorAll('.pred-trend-hit').length;
    const first = finalRequest();
    await first.finish();
    expect(count()).toBe(20);
    click(chart, /50期/);
    expect(count()).toBe(0);
    await finalRequest().finish(400);
    expect(within(chart).getByRole('alert')).toBeInTheDocument();
    for (const problem of ['short', 'duplicate', 'incomplete', 'grid', 'stale']) {
      click(chart, /重试/);
      const response = structuredClone(finalRequest().body);
      const rows = response.analysis.recentDraws;
      if (problem === 'short') Object.assign(response, first.body);
      if (problem === 'duplicate') rows[1] = rows[0];
      if (problem === 'incomplete') rows[2].front = [];
      if (problem === 'grid') response.analysis.back.gridList.pop();
      if (problem === 'stale') rows[0] = { ...rows[0], issue: '00000' };
      await finalRequest().finish(200, response);
      expect(count()).toBe(0);
      expect(within(chart).getByRole('alert')).toBeInTheDocument();
    }
    click(chart, /重试/);
    await finalRequest().finish();
    expect(count()).toBe(50);
    click(chart, /30期/);
    const stale = finalRequest();
    click(chart, /50期/);
    await finalRequest().finish();
    await stale.finish();
    expect(count()).toBe(50);
    expect(chart).toHaveTextContent(finalRequest().body.analysis.recentDraws[0].issue);
    const scrollArea = chart.querySelector('.pred-trend-wrap');
    expect(scrollArea.querySelectorAll('.pred-trend-hit')).toHaveLength(50);
    expect(scrollArea.previousElementSibling).toHaveTextContent(type === 'ssq' ? '红球' : '前区');
    expect(scrollArea.nextElementSibling).toHaveTextContent(type === 'ssq' ? '蓝球' : '后区');
  });

  it(type + '：不允许将其他策略或彩种的票作为本次随机或推荐结果', async () => {
    render(<Picks type={type} onPreview={vi.fn()} />);
    const strategy = screen.getByRole('region', { name: '统计模型算法推荐' });
    const random = screen.getByRole('region', { name: '智能随机选号' });
    const initial = requests.find(request => request.mode === 'predict');
    const draw = requests.find(request => request.mode === 'random');
    await draw.finish(200, { ...draw.body, random: initial.body.prediction });
    expect(within(random).getByRole('alert')).toBeInTheDocument();
    const unlabeled = structuredClone(initial.body);
    delete unlabeled.strategy;
    delete unlabeled.prediction.strategy;
    await initial.finish(200, unlabeled);
    expect(within(strategy).getByRole('alert')).toBeInTheDocument();
    click(strategy, /热号/);
    const otherType = type === 'ssq' ? 'dlt' : 'ssq';
    for (const patch of [{ strategy: 'balanced' }, { lotteryType: otherType }]) {
      const response = structuredClone(finalRequest().body);
      Object.assign(response.prediction, patch);
      await finalRequest().finish(200, response);
      expect(within(strategy).getByRole('alert')).toBeInTheDocument();
      expect(within(strategy).queryByRole('button', { name: /加入选号篮/ })).toBeNull();
      click(strategy, /重试/);
    }
    await finalRequest().finish();
    click(strategy, /加入选号篮/);
    expect(loadSavedTickets(type)[0].source).toBe('hot');
  });
}
