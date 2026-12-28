import React from 'react';
import {
  buildFrequencyEntries,
  getLotteryMeta,
  isSameSelectedBall,
  sortFrequencyEntries
} from '../lib/lottery.js';

function ZoneFrequencyChart({
  type,
  zone,
  label,
  frequencies,
  focusedNumbers,
  selectedBall,
  sortBy,
  onSelectBall
}) {
  const entries = sortFrequencyEntries(buildFrequencyEntries(frequencies), sortBy);
  const maxCount = entries.reduce((max, item) => Math.max(max, item.count), 0);
  const focusedSet = new Set(focusedNumbers || []);

  return (
    <div className={`freq-zone freq-zone--${type}-${zone}`}>
      <div className="freq-zone-header">
        <div className="freq-zone-title-wrap">
          <span className={`freq-zone-swatch freq-zone-swatch--${type}-${zone}`} aria-hidden="true" />
          <h3 className="freq-zone-title">{label}出现频次</h3>
          <span className="freq-zone-count">共 {entries.length} 个号码</span>
        </div>
        <span className="freq-zone-legend">
          <span className={`legend-dot legend-dot--${type}-${zone}`} aria-hidden="true" />
          当前聚焦期已开出
        </span>
      </div>

      <div
        className={`freq-bars-grid ${entries.length > 20 ? 'freq-bars-grid--dense' : 'freq-bars-grid--compact'}`}
        role="group"
        aria-label={`${label}频次柱状图`}
      >
        {entries.map((entry) => {
          const isSelected = isSameSelectedBall({ zone, number: entry.number }, selectedBall);
          const isInFocused = focusedSet.has(entry.number);
          const heightPct = maxCount > 0 ? Math.max(6, Math.round((entry.count / maxCount) * 100)) : 0;

          return (
            <button
              key={`${zone}-${entry.number}`}
              type="button"
              className={[
                'freq-bar-btn',
                `freq-bar-btn--${type}-${zone}`,
                isSelected ? 'is-selected' : '',
                isInFocused ? 'is-focused-draw' : ''
              ]
                .filter(Boolean)
                .join(' ')}
              aria-pressed={isSelected}
              aria-label={`${label} ${entry.number}，当前范围出现 ${entry.count} 次${
                isInFocused ? '，当前聚焦期已开出' : ''
              }`}
              onClick={() => onSelectBall({ zone, number: entry.number })}
            >
              <span className="freq-bar-value" aria-hidden="true">
                {entry.count}
              </span>
              <span className="freq-bar-track" aria-hidden="true">
                <span className="freq-bar-fill" style={{ height: `${heightPct}%` }} />
              </span>
              <span className="freq-bar-num">{entry.number}</span>
              <span
                className={`freq-focus-dot ${isInFocused ? 'is-visible' : ''}`}
                aria-hidden="true"
                title={isInFocused ? '当前聚焦期已开出' : undefined}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function FrequencyPanel({
  type,
  data,
  focusedDraw,
  selectedBall,
  sortBy,
  isInitialLoading,
  error,
  onChangeSortBy,
  onSelectBall
}) {
  const meta = getLotteryMeta(type);
  const stats = data?.stats;
  const matched = data?.matched ?? 0;

  return (
    <section
      id="panel-frequency"
      className={`studio-panel frequency-panel studio-panel--${type}`}
      aria-label="号码历史出现频次"
    >
      <div className="panel-header">
        <div>
          <h2 className="panel-title">同区号码频次</h2>
          <p className="panel-subtitle">
            统计口径：当前筛选范围内共 {matched.toLocaleString('zh-CN')} 期；点击任意号码柱双向联动。
          </p>
        </div>

        <div className="sort-switcher" role="group" aria-label="频次排序方式">
          <button
            type="button"
            className={`sort-btn ${sortBy === 'number' ? 'is-active' : ''}`}
            aria-pressed={sortBy === 'number'}
            onClick={() => onChangeSortBy('number')}
          >
            按号码
          </button>
          <button
            type="button"
            className={`sort-btn ${sortBy === 'count' ? 'is-active' : ''}`}
            aria-pressed={sortBy === 'count'}
            onClick={() => onChangeSortBy('count')}
          >
            按次数
          </button>
        </div>
      </div>

      {error ? (
        <div className="state-box state-box--subtle">
          <p className="state-box-desc">频次统计暂不可用，请重试加载历史数据。</p>
        </div>
      ) : isInitialLoading ? (
        <div className="freq-skeleton" aria-label="频次统计加载中">
          <div className="freq-skeleton-block" />
          <div className="freq-skeleton-block freq-skeleton-block--short" />
        </div>
      ) : !stats || matched === 0 ? (
        <div className="state-box state-box--subtle">
          <p className="state-box-desc">当前筛选范围内暂无匹配期次，频次统计为空。</p>
        </div>
      ) : (
        <div className="freq-zones-stack">
          <ZoneFrequencyChart
            type={type}
            zone="front"
            label={stats.front?.label || meta.front.label}
            frequencies={stats.front?.frequencies || []}
            focusedNumbers={focusedDraw?.front || []}
            selectedBall={selectedBall}
            sortBy={sortBy}
            onSelectBall={onSelectBall}
          />
          <ZoneFrequencyChart
            type={type}
            zone="back"
            label={stats.back?.label || meta.back.label}
            frequencies={stats.back?.frequencies || []}
            focusedNumbers={focusedDraw?.back || []}
            selectedBall={selectedBall}
            sortBy={sortBy}
            onSelectBall={onSelectBall}
          />
        </div>
      )}
    </section>
  );
}
