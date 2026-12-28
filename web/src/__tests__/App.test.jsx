import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRequire } from 'node:module';
import App from '../App.jsx';
import { fetchHistoryData } from '../lib/api.js';

const { query } = createRequire(import.meta.url)('../../server.js');

const SSQ_SAMPLE = {
  latest: {
    issue: '2026143',
    date: '2026-12-13',
    front: ['07', '15', '17', '21', '27', '30'],
    back: ['14']
  },
  earliest: '2013-01-01',
  total: 2101,
  matched: 2101,
  page: 1,
  pages: 263,
  rows: [
    {
      issue: '2026143',
      date: '2026-12-13',
      front: ['07', '15', '17', '21', '27', '30'],
      back: ['14']
    },
    {
      issue: '2026142',
      date: '2026-12-10',
      front: ['01', '03', '05', '15', '21', '22'],
      back: ['08']
    },
    {
      issue: '2026141',
      date: '2026-12-08',
      front: ['10', '15', '20', '28', '32', '33'],
      back: ['01']
    }
  ],
  stats: {
    front: {
      label: '红球',
      count: 6,
      frequencies: [
        408, 414, 356, 369, 366, 429, 384, 379, 414, 400, 365, 370, 380, 433, 385, 365, 401,
        392, 396, 386, 335, 428, 364, 376, 375, 392, 394, 341, 349, 364, 355, 385, 356
      ]
    },
    back: {
      label: '蓝球',
      count: 1,
      frequencies: [149, 124, 130, 139, 124, 132, 139, 131, 115, 119, 128, 140, 112, 129, 145, 145]
    }
  }
};

const DLT_SAMPLE = {
  latest: {
    issue: '26143',
    date: '2026-12-14',
    front: ['01', '04', '21', '25', '28'],
    back: ['06', '10']
  },
  earliest: '2020-04-29',
  total: 1000,
  matched: 1000,
  page: 1,
  pages: 125,
  rows: [
    {
      issue: '26143',
      date: '2026-12-14',
      front: ['01', '04', '21', '25', '28'],
      back: ['06', '10']
    },
    {
      issue: '26142',
      date: '2026-12-12',
      front: ['13', '23', '28', '31', '35'],
      back: ['03', '09']
    }
  ],
  stats: {
    front: {
      label: '前区',
      count: 5,
      frequencies: Array.from({ length: 35 }, (_, i) => 120 + (i % 10) * 5)
    },
    back: {
      label: '后区',
      count: 2,
      frequencies: Array.from({ length: 12 }, (_, i) => 150 + i * 3)
    }
  }
};

function mockJsonResponse(body, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' }
    })
  );
}

function setupMatchMedia(reduced = false) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches: query.includes('prefers-reduced-motion') ? reduced : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn()
    }))
  });
}

describe('开奖档案室前端核心交互与降级路径', () => {
  let fetchMock;

  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/');
    setupMatchMedia(false);
    fetchMock = vi.fn((url) => {
      const parsed = new URL(url, 'http://127.0.0.1');
      if (parsed.searchParams.get('type') === 'dlt') {
        return mockJsonResponse(DLT_SAMPLE);
      }
      if (parsed.searchParams.get('issue') === '9999999') {
        return mockJsonResponse({
          ...SSQ_SAMPLE,
          matched: 0,
          page: 0,
          pages: 0,
          rows: [],
          stats: {
            front: { label: '红球', count: 6, frequencies: Array(33).fill(0) },
            back: { label: '蓝球', count: 1, frequencies: Array(16).fill(0) }
          }
        });
      }
      return mockJsonResponse(SSQ_SAMPLE);
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('无 WebGL 环境自动降级为 2D 舞台，并支持选期次切换、重号提示与回到最新期', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByRole('heading', { name: '第 2026143 期' })).toBeInTheDocument();
    expect(screen.getByTestId('lottery-stage-2d')).toBeInTheDocument();
    expect(screen.getByText('本地收录 2,101 期')).toBeInTheDocument();

    // 点击历史列表中的 2026142 期切换到历史回看
    await user.click(screen.getByRole('button', { name: /第 2026142 期.*2026-12-10/ }));
    expect(screen.getByRole('heading', { name: '第 2026142 期' })).toBeInTheDocument();
    expect(screen.getByText('历史期次回看')).toBeInTheDocument();
    expect(screen.getByText(/与上一聚焦期同区重号：红球15、红球21/)).toBeInTheDocument();

    // 点击回到最新期
    await user.click(screen.getByRole('button', { name: '回到最新期' }));
    expect(screen.getByRole('heading', { name: '第 2026143 期' })).toBeInTheDocument();
    expect(screen.getByText('本地最新收录')).toBeInTheDocument();
  });

  it('支持点球 ↔ 同区频次 ↔ 历史记录完整双向联动与多种取消方式', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: '第 2026143 期' });

    // 1. 点击 2D 舞台上的红球 15
    const stage2d = screen.getByTestId('lottery-stage-2d');
    const ball15 = within(stage2d).getByRole('button', { name: /红球 15/ });
    await user.click(ball15);

    expect(ball15).toHaveAttribute('aria-pressed', 'true');
    const insightBar = screen.getByTestId('stage-insight-bar');
    expect(insightBar).toHaveTextContent('已联动 · 红球 15');
    expect(insightBar).toHaveTextContent('385');
    const historyBanner = screen.getByTestId('history-link-banner');
    expect(historyBanner).toHaveTextContent('已联动：红球 15');
    expect(historyBanner).toHaveTextContent('3 / 3');

    // 2. 再次点击同一颗球取消联动
    await user.click(ball15);
    expect(screen.queryByTestId('stage-insight-bar')).not.toBeInTheDocument();

    // 3. 点击频次柱中不在当前聚焦期的红球 03
    const freqBar03 = screen.getByRole('button', { name: /红球 03，当前范围出现 356 次/ });
    await user.click(freqBar03);
    expect(screen.getByTestId('stage-insight-bar')).toHaveTextContent(
      '红球 03 未出现在第 2026143 期'
    );
    expect(screen.getByTestId('history-link-banner')).toHaveTextContent('1 / 3');

    // 通过“查看命中期次”一键聚焦到 2026142 期
    await user.click(screen.getByRole('button', { name: /查看命中期次（第 2026142 期）/ }));
    expect(screen.getByRole('heading', { name: '第 2026142 期' })).toBeInTheDocument();

    // 4. 按 Esc 键取消联动
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('stage-insight-bar')).not.toBeInTheDocument();

    // 5. 点击历史行内的蓝球 08 触发联动，再点击舞台区取消联动按钮取消
    await user.click(screen.getByRole('button', { name: '第 2026142 期 蓝球 08' }));
    const insightBarAfterBlue = screen.getByTestId('stage-insight-bar');
    expect(insightBarAfterBlue).toHaveTextContent('已联动 · 蓝球 08');
    await user.click(within(insightBarAfterBlue).getByRole('button', { name: '取消联动 蓝球 08' }));
    expect(screen.queryByTestId('stage-insight-bar')).not.toBeInTheDocument();
  });

  it('校验非法日期不发请求，支持快捷时段查询、空态清空与切换大乐透', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: '第 2026143 期' });
    const initialCalls = fetchMock.mock.calls.length;

    // 输入开始日期晚于结束日期
    await user.type(screen.getByLabelText('开始日期'), '2026-12-20');
    await user.type(screen.getByLabelText('结束日期'), '2026-12-01');
    await user.click(screen.getByRole('button', { name: '查询' }));

    expect(screen.getByRole('alert')).toHaveTextContent('开始日期不能晚于结束日期');
    expect(fetchMock.mock.calls.length).toBe(initialCalls);

    // 点击「近 90 天」快捷时段基于 2026-12-13 发起真实查询
    await user.click(screen.getByRole('button', { name: '近 90 天' }));
    await waitFor(() => {
      const lastUrl = fetchMock.mock.calls.at(-1)[0];
      expect(lastUrl).toContain('start=2026-09-15');
      expect(lastUrl).toContain('end=2026-12-13');
    });

    // 触发空结果态并一键清空
    await user.type(screen.getByLabelText('期号（完整或前缀）'), '9999999');
    await user.click(screen.getByRole('button', { name: '查询' }));
    expect(await screen.findByText('没有找到符合条件的开奖记录')).toBeInTheDocument();
    const stage = screen.getByRole('region', { name: '开奖号码立体舞台' });
    expect(within(stage).getByRole('status')).toHaveTextContent('当前筛选无匹配，展示本地最新期');
    expect(within(stage).getByRole('heading')).toHaveTextContent('2026143');

    await user.click(screen.getByRole('button', { name: '清空筛选查看全部' }));
    await waitFor(() => expect(stage).not.toHaveTextContent('当前筛选无匹配'));
    expect(await screen.findByRole('heading', { name: '第 2026143 期' })).toBeInTheDocument();

    // 切换至大乐透并自动清空联动
    await user.click(screen.getByRole('tab', { name: '大乐透' }));
    expect(await screen.findByRole('heading', { name: '第 26143 期' })).toBeInTheDocument();
    expect(screen.getByText('本地收录 1,000 期')).toBeInTheDocument();
  });

  it('历史接口双向返回另一彩种的 200 正文时隐藏错包，重试后按当前彩种恢复', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: '第 2026143 期' });
    for (const [name, type, other] of [['大乐透', 'dlt', 'ssq'], ['双色球', 'ssq', 'dlt']]) {
      const wrong = query(other);
      fetchMock.mockReturnValueOnce(mockJsonResponse(wrong));
      await user.click(screen.getByRole('tab', { name }));
      const stage = screen.getByRole('region', { name: '开奖号码立体舞台' });
      expect(within(stage).getByRole('alert')).toHaveTextContent(name + '开奖数据加载失败');
      expect(document.body).not.toHaveTextContent(wrong.latest.issue);
      expect(screen.queryByRole('listitem')).toBeNull();
      expect(screen.queryByRole('group', { name: /频次柱状图/ })).toBeNull();
      await user.click(within(stage).getByRole('button', { name: '重试加载舞台' }));
      expect(fetchMock.mock.calls.at(-1)[0]).toContain('type=' + type);
      expect(within(stage).getByRole('heading')).toHaveTextContent(query(type).latest.issue);
    }
  });

  it('同彩种筛选收到错包时保留原舞台、隐藏统计，按原筛选重试', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: '第 2026143 期' });
    fetchMock.mockReturnValueOnce(mockJsonResponse(query('dlt')));
    await user.type(screen.getByLabelText('期号（完整或前缀）'), '2026133{Enter}');
    const stage = screen.getByRole('region', { name: '开奖号码立体舞台' });
    expect(within(stage).getByRole('alert')).toHaveTextContent('查询失败');
    expect(within(stage).getByRole('heading')).toHaveTextContent('2026143');
    expect(screen.queryByRole('listitem')).toBeNull();
    expect(screen.queryByRole('group', { name: /频次柱状图/ })).toBeNull();
    fetchMock.mockReturnValueOnce(mockJsonResponse(query('ssq', { issue: '2026133' })));
    await user.click(within(stage).getByRole('button', { name: '重试查询' }));
    expect(fetchMock.mock.calls.at(-1)[0]).toContain('issue=2026133');
    expect(within(stage).getByRole('heading')).toHaveTextContent('2026133');
    expect(screen.getByRole('listitem')).toHaveTextContent('2026133');
  });

  it('切回原彩种后忽略迟到的有效历史与错包错误', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: '第 2026143 期' });
    for (const late of [DLT_SAMPLE, SSQ_SAMPLE]) {
      let finish;
      fetchMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      await user.click(screen.getByRole('tab', { name: '大乐透' }));
      await user.click(screen.getByRole('tab', { name: '双色球' }));
      await act(async () => finish(await mockJsonResponse(late)));
      expect(screen.getByRole('heading', { name: '第 2026143 期' })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByRole('group', { name: '蓝球频次柱状图' })).toBeInTheDocument();
    }
  });

  it.each(['ssq', 'dlt'])('%s：按彩种核对每条开奖、最新期、分区和频次数组', async type => {
    const other = type === 'ssq' ? 'dlt' : 'ssq';
    const payload = query(type);
    const corruptions = [
      data => { data.type = other; },
      data => { data.latest.issue = query(other).latest.issue; },
      data => { data.rows.at(-1).front.pop(); },
      data => { data.rows[1].back[0] = String(data.stats.back.frequencies.length + 1); },
      data => { data.rows[2].front[1] = data.rows[2].front[0]; },
      data => { data.stats.front.frequencies.pop(); },
      data => { data.stats.back.count += 1; }
    ];
    for (const corrupt of corruptions) {
      const response = structuredClone(payload);
      corrupt(response);
      fetchMock.mockReturnValueOnce(mockJsonResponse(response));
      await expect(fetchHistoryData({ type })).rejects.toMatchObject({ code: 'INVALID_PAYLOAD' });
    }
    const empty = query(type, { issue: '9999999' });
    fetchMock.mockReturnValueOnce(mockJsonResponse({ ...empty, latest: query(other).latest }));
    await expect(fetchHistoryData({ type })).rejects.toMatchObject({ code: 'INVALID_PAYLOAD' });
  });

  it.each(['ssq', 'dlt'])('%s：第三期查询空结果后回最新，只改变舞台和提示', async type => {
    const user = userEvent.setup();
    const { rows, latest } = query(type);
    fetchMock.mockImplementation(url => {
      const params = new URL(url, 'http://localhost').searchParams;
      return mockJsonResponse(query(params.get('type'), { issue: params.get('issue') || '' }));
    });
    render(<App />);
    await screen.findByRole('heading', { name: '第 2026143 期' });
    if (type === 'dlt') await user.click(screen.getByRole('tab', { name: '大乐透' }));
    await user.click(screen.getByRole('button', { name: new RegExp('第 ' + rows[2].issue + ' 期 .*周') }));
    const input = screen.getByLabelText('期号（完整或前缀）');
    await user.type(input, '9999999{Enter}');
    const stage = screen.getByRole('region', { name: '开奖号码立体舞台' });
    expect(stage).toHaveTextContent(rows[2].issue);
    expect(stage).toHaveTextContent('展示筛选前的期次');
    const requests = fetchMock.mock.calls.length;
    await user.click(within(stage).getByRole('button', { name: '回到最新期' }));
    expect(stage).toHaveTextContent(latest.issue);
    expect(stage).toHaveTextContent('当前筛选无匹配，展示本地最新期');
    expect(stage).not.toHaveTextContent('筛选前的期次');
    expect(fetchMock.mock.calls).toHaveLength(requests);
    expect(input).toHaveValue('9999999');
    expect(screen.getByText('没有找到符合条件的开奖记录')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /频次柱状图/ })).toBeNull();
    await user.clear(input);
    await user.type(input, rows[2].issue + '{Enter}');
    await user.click(within(stage).getByRole('button', { name: '回到最新期' }));
    expect(stage).toHaveTextContent('本地最新期不在当前筛选范围');
    expect(screen.getByRole('listitem')).toHaveTextContent(rows[2].issue);
    await user.click(screen.getByRole('button', { name: '清空' }));
    expect(stage).not.toHaveTextContent('当前筛选');
  });

  it('查询指定期次时舞台跟随结果，失败隐藏旧统计，重试后恢复联动', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: '第 2026143 期' });
    await user.click(screen.getByRole('button', { name: '红球 15' }));
    await user.type(screen.getByLabelText('期号（完整或前缀）'), '2026141');
    fetchMock.mockReturnValueOnce(mockJsonResponse({}, 500));
    await user.click(screen.getByRole('button', { name: '查询' }));
    const retry = await screen.findByRole('button', { name: '重试查询' });
    expect(screen.queryByTestId('stage-insight-bar')).toBeNull();
    expect(screen.queryByTestId('history-link-banner')).toBeNull();
    fetchMock.mockReturnValueOnce(mockJsonResponse({
      ...SSQ_SAMPLE, rows: [SSQ_SAMPLE.rows[2]], matched: 1, pages: 1
    }));
    await user.click(retry);
    expect(await screen.findByRole('heading', { name: '第 2026141 期' })).toBeInTheDocument();
    expect(screen.getByTestId('history-link-banner')).toHaveTextContent('1 / 1');
  });

  it('方向键循环切换彩种并聚焦，切换失败后可在舞台重试当前彩种', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: '第 2026143 期' });
    const ssq = screen.getByRole('tab', { name: '双色球' });
    const dlt = screen.getByRole('tab', { name: '大乐透' });
    ssq.focus();
    fetchMock.mockReturnValueOnce(mockJsonResponse({}, 500));
    await user.keyboard('{ArrowLeft}');
    expect(dlt).toHaveFocus();
    expect(dlt).toHaveAttribute('aria-selected', 'true');
    expect(ssq).toHaveAttribute('tabindex', '-1');
    const stage = screen.getByRole('region', { name: '开奖号码立体舞台' });
    expect(await within(stage).findByRole('alert')).toHaveTextContent('HTTP 500');
    expect(stage).not.toHaveTextContent('2026143');
    expect(stage).not.toHaveTextContent('正在加载');
    expect(within(stage).queryByLabelText('开奖舞台加载中')).toBeNull();
    await user.click(within(stage).getByRole('button', { name: '重试加载舞台' }));
    expect(await within(stage).findByRole('heading', { name: '第 26143 期' })).toBeInTheDocument();
    dlt.focus();
    await user.keyboard('{ArrowRight}');
    expect(ssq).toHaveFocus();
    expect(ssq).toHaveAttribute('aria-selected', 'true');
    expect(await within(stage).findByRole('heading', { name: '第 2026143 期' })).toBeInTheDocument();
  });

  it('妥善处理接口异常并支持点击重试恢复，支持数据说明弹窗与频次排序', async () => {
    const user = userEvent.setup();
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(<App />);

    expect(await screen.findByText('历史数据加载失败')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '双色球开奖数据加载失败' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '重试加载' }));
    expect(await screen.findByRole('heading', { name: '第 2026143 期' })).toBeInTheDocument();

    // 频次排序切换为按次数
    await user.click(screen.getByRole('button', { name: '按次数' }));
    const frontChart = screen.getByRole('group', { name: '红球频次柱状图' });
    const firstBar = within(frontChart).getAllByRole('button')[0];
    expect(firstBar).toHaveAttribute('aria-label', expect.stringContaining('红球 14'));

    // 打开数据说明弹窗验证透明披露
    await user.click(screen.getByRole('button', { name: '数据与免责说明' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('中国福利彩票');
    expect(dialog).toHaveTextContent('不能预测未来');
    await user.click(within(dialog).getByRole('button', { name: '关闭数据说明弹窗' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('响应 prefers-reduced-motion 与 ?render=2d 参数并支持手动切换精简动效', async () => {
    window.history.replaceState({}, '', '/?render=2d');
    setupMatchMedia(true);
    const user = userEvent.setup();
    const { container } = render(<App />);

    await screen.findByRole('heading', { name: '第 2026143 期' });
    expect(screen.getByTestId('lottery-stage-2d')).toBeInTheDocument();
    expect(container.querySelector('.app-shell')).toHaveClass('is-reduced-motion');

    const motionBtn = screen.getByRole('button', { name: '精简动效' });
    expect(motionBtn).toHaveAttribute('aria-pressed', 'true');
    await user.click(motionBtn);
    expect(screen.getByRole('button', { name: '标准动效' })).toHaveAttribute('aria-pressed', 'false');
    expect(container.querySelector('.app-shell')).not.toHaveClass('is-reduced-motion');
  });

  it('空结果（matched === 0）时不显示第 1 名，并验证底部浮动联动条仅在舞台滚出视口后显现', async () => {
    let observerCallback = null;
    class MockIntersectionObserver {
      constructor(cb) {
        observerCallback = cb;
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);

    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: '第 2026143 期' });

    // 先选中红球 15
    const stage2d = screen.getByTestId('lottery-stage-2d');
    await user.click(within(stage2d).getByRole('button', { name: /红球 15/ }));

    // 直接跳至页末时，浮条要在舞台离开视口之前就占好位置。
    const bar = screen.getByTestId('mobile-floating-linkbar');
    expect(bar).not.toBeVisible();
    expect(screen.getByRole('contentinfo').nextElementSibling).toBe(bar);

    // 模拟舞台滚出可视区 -> 底部浮动联动条显现
    act(() => {
      observerCallback?.([{ isIntersecting: false }]);
    });
    expect(bar).toBeVisible();
    expect(bar).toHaveTextContent('已联动 红球 15');

    // 模拟滚回舞台区域 -> 底部浮动联动条自动隐藏
    act(() => {
      observerCallback?.([{ isIntersecting: true }]);
    });
    expect(bar).not.toBeVisible();

    // 在保留联动选中的情况下查询无匹配期号 9999999
    await user.type(screen.getByLabelText('期号（完整或前缀）'), '9999999');
    await user.click(screen.getByRole('button', { name: '查询' }));
    expect(await screen.findByText('没有找到符合条件的开奖记录')).toBeInTheDocument();

    // 舞台洞察条不得出现“第 1 / 33 名”，应明确提示无匹配期次暂无频次统计
    const insightBar = screen.getByTestId('stage-insight-bar');
    expect(insightBar).toHaveTextContent('当前筛选范围无匹配期次，暂无频次统计');
    expect(insightBar).not.toHaveTextContent('同区第 1');
  });
});
