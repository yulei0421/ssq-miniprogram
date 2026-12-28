import React from 'react';
import {
  buildPageLinks,
  formatWeekday,
  getLotteryMeta,
  hasBallInDraw,
  isSameSelectedBall
} from '../lib/lottery.js';

export default function HistoryPanel({
  type,
  data,
  focusedIssue,
  selectedBall,
  ballInsight,
  isInitialLoading,
  isRefetching,
  error,
  onFocusDraw,
  onSelectBall,
  onClearSelection,
  onPageChange,
  onResetFilters,
  onRetry
}) {
  const meta = getLotteryMeta(type);
  const rows = data?.rows || [];
  const page = data?.page || 1;
  const pages = data?.pages || 0;
  const pageLinks = buildPageLinks(page, pages);

  return (
    <section
      id="panel-history"
      className={`studio-panel history-panel studio-panel--${type}`}
      aria-label="历史开奖记录"
    >
      <div className="panel-header">
        <div>
          <h2 className="panel-title">历史开奖记录</h2>
          <p className="panel-subtitle">
            点击任意一期可在上方立体舞台重排回看；点击行内任意号球可双向联动频次与命中记录。
          </p>
        </div>
        <div className="panel-header-right">
          {isRefetching && (
            <span className="inline-loading-tag" role="status" aria-live="polite">
              正在更新…
            </span>
          )}
          {pages > 0 && (
            <span className="panel-page-meta">
              第 {page} / {pages} 页
            </span>
          )}
        </div>
      </div>

      {ballInsight && rows.length > 0 && (
        <div className="history-link-banner" role="status" aria-live="polite" data-testid="history-link-banner">
          <div className="history-link-info">
            <span className={`link-dot link-dot--${type}-${ballInsight.ball.zone}`} aria-hidden="true" />
            <span>
              已联动：<strong>{ballInsight.label}</strong> · 当前页命中{' '}
              <strong>
                {ballInsight.matchedCountOnPage} / {ballInsight.pageRowCount}
              </strong>{' '}
              期
            </span>
          </div>
          <div className="history-link-actions">
            {!ballInsight.inFocusedDraw && ballInsight.matchedRowsOnPage.length > 0 && (
              <button
                type="button"
                className="mini-btn mini-btn--accent"
                onClick={() => onFocusDraw(ballInsight.matchedRowsOnPage[0])}
              >
                查看命中期次
              </button>
            )}
            <button
              type="button"
              className="mini-btn"
              onClick={onClearSelection}
              aria-label={`取消联动 ${ballInsight.label}`}
            >
              取消联动 ×
            </button>
          </div>
        </div>
      )}

      {error ? (
        <div className="state-box state-box--error" role="alert">
          <p className="state-box-title">历史数据加载失败</p>
          <p className="state-box-desc">{error.message}</p>
          <button type="button" className="btn btn--primary" onClick={onRetry}>
            重试加载
          </button>
        </div>
      ) : isInitialLoading ? (
        <div className="history-skeleton-list" aria-label="历史开奖加载中">
          {Array.from({ length: 8 }, (_, idx) => (
            <div key={idx} className="history-skeleton-row" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="state-box state-box--empty" role="status">
          <p className="state-box-title">没有找到符合条件的开奖记录</p>
          <p className="state-box-desc">
            请尝试放宽日期区间、核对期号前缀，或一键清空当前筛选条件查看全部历史。
          </p>
          <button type="button" className="btn btn--primary" onClick={onResetFilters}>
            清空筛选查看全部
          </button>
        </div>
      ) : (
        <>
          <div className={`history-list ${isRefetching ? 'is-refetching' : ''}`} role="list">
            {rows.map((row) => {
              const isFocused = row.issue === focusedIssue;
              const isMatchedByBall = Boolean(selectedBall && hasBallInDraw(row, selectedBall));
              const weekday = formatWeekday(row.date);

              return (
                <article
                  key={row.issue}
                  role="listitem"
                  data-issue={row.issue}
                  className={[
                    'history-row',
                    isFocused ? 'is-focused' : '',
                    isMatchedByBall ? `is-ball-matched is-ball-matched--${type}-${selectedBall.zone}` : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => onFocusDraw(row)}
                >
                  <div className="history-row-head">
                    <button
                      type="button"
                      className="history-issue-btn"
                      aria-current={isFocused ? 'true' : undefined}
                      onClick={(event) => {
                        event.stopPropagation();
                        onFocusDraw(row);
                      }}
                    >
                      <span className="history-issue-num">第 {row.issue} 期</span>
                      <span className="history-issue-date">
                        {row.date} {weekday}
                      </span>
                    </button>
                    <div className="history-row-tags">
                      {isFocused && <span className="row-tag row-tag--focused">当前聚焦</span>}
                      {isMatchedByBall && (
                        <span className={`row-tag row-tag--hit row-tag--${type}-${selectedBall.zone}`}>
                          命中
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="history-balls-wrap" aria-label={`第 ${row.issue} 期开奖号码`}>
                    <div className="history-zone-group history-zone-group--front">
                      {row.front.map((num) => {
                        const isBallActive = isSameSelectedBall({ zone: 'front', number: num }, selectedBall);
                        const isMuted = Boolean(selectedBall && !isBallActive);
                        return (
                          <button
                            key={`${row.issue}-f-${num}`}
                            type="button"
                            className={[
                              'mini-ball',
                              `mini-ball--${type}-front`,
                              isBallActive ? 'is-selected' : '',
                              isMuted ? 'is-muted' : ''
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            aria-pressed={isBallActive}
                            aria-label={`第 ${row.issue} 期 ${meta.front.label} ${num}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelectBall({ zone: 'front', number: num });
                            }}
                          >
                            <span className="mini-ball-core">{num}</span>
                          </button>
                        );
                      })}
                    </div>

                    <span className="history-zone-divider" aria-hidden="true" />

                    <div className="history-zone-group history-zone-group--back">
                      {row.back.map((num) => {
                        const isBallActive = isSameSelectedBall({ zone: 'back', number: num }, selectedBall);
                        const isMuted = Boolean(selectedBall && !isBallActive);
                        return (
                          <button
                            key={`${row.issue}-b-${num}`}
                            type="button"
                            className={[
                              'mini-ball',
                              `mini-ball--${type}-back`,
                              isBallActive ? 'is-selected' : '',
                              isMuted ? 'is-muted' : ''
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            aria-pressed={isBallActive}
                            aria-label={`第 ${row.issue} 期 ${meta.back.label} ${num}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelectBall({ zone: 'back', number: num });
                            }}
                          >
                            <span className="mini-ball-core">{num}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {pages > 1 && (
            <nav className="pagination" aria-label="历史开奖分页">
              <button
                type="button"
                className="page-btn page-btn--prev"
                disabled={page <= 1 || isRefetching}
                onClick={() => onPageChange(page - 1)}
              >
                上一页
              </button>

              <div className="page-numbers">
                {pageLinks.map((item, idx) =>
                  item === null ? (
                    <span key={`ellipsis-${idx}`} className="page-ellipsis" aria-hidden="true">
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      className={`page-btn page-btn--num ${item === page ? 'is-current' : ''}`}
                      aria-current={item === page ? 'page' : undefined}
                      disabled={isRefetching}
                      onClick={() => onPageChange(item)}
                    >
                      {item}
                    </button>
                  )
                )}
              </div>

              <button
                type="button"
                className="page-btn page-btn--next"
                disabled={page >= pages || isRefetching}
                onClick={() => onPageChange(page + 1)}
              >
                下一页
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
