import React from 'react';
import { getLotteryMeta } from '../lib/lottery.js';

export default function HeaderBar({ type, data, error, onChangeType, onOpenNotice }) {
  const meta = getLotteryMeta(type);
  const totalFormatted = typeof data?.total === 'number' ? data.total.toLocaleString('zh-CN') : '—';
  const rangeText =
    data?.earliest && data?.latest?.date
      ? `${data.earliest} 至 ${data.latest.date}`
      : error ? '本地档案读取失败' : '正在读取本地档案…';

  function handleTabKeyDown(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const tabs = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'));
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const nextTab = tabs[(tabs.indexOf(event.target) + step + tabs.length) % tabs.length];
    nextTab.focus();
    nextTab.click();
  }

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <div className="brand-block">
          <div className={`brand-emblem brand-emblem--${type}`} aria-hidden="true">
            <span className="brand-dot brand-dot--primary" />
            <span className="brand-dot brand-dot--secondary" />
          </div>
          <div className="brand-copy">
            <div className="brand-title-row">
              <span className="brand-title">开奖档案室</span>
              <span className="brand-edition">三维统一工作台</span>
            </div>
            <p className="brand-subtitle">
              {meta.subtitle} · {meta.scheduleText}
            </p>
          </div>
        </div>

        <nav className="lottery-switcher" role="tablist" aria-label="彩种切换" onKeyDown={handleTabKeyDown}>
          <button
            type="button"
            role="tab"
            aria-selected={type === 'ssq'}
            tabIndex={type === 'ssq' ? 0 : -1}
            className={`switcher-tab switcher-tab--ssq ${type === 'ssq' ? 'is-active' : ''}`}
            onClick={() => onChangeType('ssq')}
          >
            <span className="switcher-swatch switcher-swatch--ssq" aria-hidden="true" />
            双色球
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={type === 'dlt'}
            tabIndex={type === 'dlt' ? 0 : -1}
            className={`switcher-tab switcher-tab--dlt ${type === 'dlt' ? 'is-active' : ''}`}
            onClick={() => onChangeType('dlt')}
          >
            <span className="switcher-swatch switcher-swatch--dlt" aria-hidden="true" />
            大乐透
          </button>
        </nav>

        <div className="header-meta-group">
          <div className="archive-summary" aria-label="本地收录概览">
            <span className="archive-summary-count">本地收录 {totalFormatted} 期</span>
            <span className="archive-summary-range">{rangeText}</span>
          </div>
          <button type="button" className="notice-trigger" onClick={onOpenNotice}>
            数据与免责说明
          </button>
        </div>
      </div>
    </header>
  );
}
