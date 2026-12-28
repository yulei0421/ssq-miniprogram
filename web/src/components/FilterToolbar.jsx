import React from 'react';
import { PRESET_OPTIONS, detectActivePreset } from '../lib/lottery.js';

export default function FilterToolbar({
  draftFilters,
  appliedFilters,
  latestDate,
  earliestDate,
  validationError,
  error,
  isLoading,
  matchedCount,
  totalCount,
  onDraftChange,
  onSubmit,
  onReset,
  onApplyPreset
}) {
  const activePreset = detectActivePreset(appliedFilters, latestDate);
  const hasActiveFilters = Boolean(
    appliedFilters.issue.trim() || appliedFilters.start || appliedFilters.end
  );

  const handleSubmit = (event) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <section className="filter-card" aria-label="历史数据筛选工具条">
      <form className="filter-form" onSubmit={handleSubmit} noValidate>
        <div className="filter-top-row">
          <div className="preset-group" role="group" aria-label="快捷时间段筛选">
            <span className="filter-group-label">快捷时段</span>
            <div className="preset-pills">
              {PRESET_OPTIONS.map((preset) => {
                const isActive = activePreset === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    className={`preset-pill ${isActive ? 'is-active' : ''}`}
                    aria-pressed={isActive}
                    disabled={preset.key !== 'all' && !latestDate}
                    onClick={() => onApplyPreset(preset.key)}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="filter-match-badge" aria-live="polite">
            {typeof matchedCount === 'number' && typeof totalCount === 'number' ? (
              <>
                当前匹配 <strong>{matchedCount.toLocaleString('zh-CN')}</strong> /{' '}
                {totalCount.toLocaleString('zh-CN')} 期
              </>
            ) : (
              error ? '筛选结果加载失败' : '等待载入筛选结果'
            )}
          </div>
        </div>

        <div className="filter-fields-row">
          <label className="filter-field filter-field--issue">
            <span className="filter-label">期号（完整或前缀）</span>
            <input
              type="text"
              inputMode="numeric"
              name="issue"
              value={draftFilters.issue}
              onChange={(e) => onDraftChange({ ...draftFilters, issue: e.target.value })}
              placeholder="例如 2026 或 2026143"
              aria-invalid={Boolean(validationError && validationError.includes('期号'))}
            />
          </label>

          <label className="filter-field">
            <span className="filter-label">开始日期</span>
            <input
              type="date"
              name="start"
              value={draftFilters.start}
              min={earliestDate || undefined}
              max={latestDate || undefined}
              onChange={(e) => onDraftChange({ ...draftFilters, start: e.target.value })}
              aria-invalid={Boolean(validationError && validationError.includes('日期'))}
            />
          </label>

          <label className="filter-field">
            <span className="filter-label">结束日期</span>
            <input
              type="date"
              name="end"
              value={draftFilters.end}
              min={earliestDate || undefined}
              max={latestDate || undefined}
              onChange={(e) => onDraftChange({ ...draftFilters, end: e.target.value })}
              aria-invalid={Boolean(validationError && validationError.includes('日期'))}
            />
          </label>

          <div className="filter-actions">
            <button type="submit" className="btn btn--primary" disabled={isLoading}>
              查询
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={onReset}
              disabled={isLoading && !hasActiveFilters && !draftFilters.issue && !draftFilters.start && !draftFilters.end}
            >
              清空
            </button>
          </div>
        </div>

        {validationError && (
          <div className="filter-error-banner" role="alert">
            {validationError}
          </div>
        )}
      </form>
    </section>
  );
}
