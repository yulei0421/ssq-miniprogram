import React from 'react';
import { PREVIEW_DISCLAIMER_TEXT } from '../lib/stagePreview.js';
import LotteryStage3D from './LotteryStage3D.jsx';
import LotteryStage2D from './LotteryStage2D.jsx';
import {
  computeDrawMetrics,
  formatWeekday,
  getLotteryMeta,
  isSameSelectedBall
} from '../lib/lottery.js';

export default function StageSection({
  stageRef,
  previewTicket,
  onClosePreview,
  type,
  focusedDraw,
  latestDraw,
  overlapNumbers,
  selectedBall,
  ballInsight,
  renderMode,
  renderFallbackReason,
  webglSupported,
  reducedMotion,
  canStepPrev,
  canStepNext,
  isLoading,
  error,
  noMatches,
  latestOutsideFilter,
  onRetry,
  onSelectBall,
  onClearSelection,
  onStepPrev,
  onStepNext,
  onReturnLatest,
  onFocusMatchedRow,
  onToggleRenderMode,
  onToggleReducedMotion,
  onWebGLContextLost
}) {
  const meta = getLotteryMeta(type);
  const preview = Boolean(previewTicket);
  if (!focusedDraw && !isLoading) {
    return (
      <section ref={stageRef} className={`stage-card stage-card--${type}`} aria-label="开奖号码立体舞台">
        {error ? (
          <div role="alert">
            <h1 className="stage-issue-title">{meta.name}开奖数据加载失败</h1>
            <p>{error.message}</p>
            <button type="button" className="stage-btn stage-btn--accent" onClick={onRetry}>
              重试加载舞台
            </button>
          </div>
        ) : (
          <h1 className="stage-issue-title">{meta.name}暂无可展示的开奖期次</h1>
        )}
      </section>
    );
  }
  const isLatest = Boolean(focusedDraw && latestDraw && focusedDraw.issue === latestDraw.issue);
  let filterNotice = '';
  if (noMatches) {
    filterNotice = isLatest ? '当前筛选无匹配，展示本地最新期' : '当前筛选无匹配，展示筛选前的期次';
  } else if (isLatest && latestOutsideFilter) {
    filterNotice = '本地最新期不在当前筛选范围，历史记录和频次仍按筛选条件展示';
  }
  const metrics = focusedDraw ? computeDrawMetrics(focusedDraw, type) : null;
  const weekday = focusedDraw && !preview ? formatWeekday(focusedDraw.date) : '';
  const hasOverlap =
    Boolean(overlapNumbers) && (overlapNumbers.front.size > 0 || overlapNumbers.back.size > 0);

  return (
    <section
      ref={stageRef}
      className={`stage-card stage-card--${type}`}
      aria-label={preview ? "模拟组合立体舞台" : "开奖号码立体舞台"}
    >
      <div className="stage-header">
        <div className="stage-meta">
          <div className="stage-title-row">
            {preview ? (
              <span className="stage-badge stage-badge--archive">模拟组合</span>
            ) : focusedDraw && (
              <span className={`stage-badge ${isLatest ? 'stage-badge--latest' : 'stage-badge--archive'}`}>
                {isLatest ? '本地最新收录' : '历史期次回看'}
              </span>
            )}
            <h1 className="stage-issue-title">
              {preview ? previewTicket.sourceLabel : focusedDraw ? `第 ${focusedDraw.issue} 期` : '正在加载最新开奖期次…'}
            </h1>
            {focusedDraw && !preview && (
              <span className="stage-date-text">
                {focusedDraw.date} {weekday}
              </span>
            )}
          </div>
          {filterNotice && !preview && (
            <span className="stage-filter-notice" role="status">
              {filterNotice}
            </span>
          )}
          {error && !preview && (
            <span className="stage-filter-notice" role="alert">
              查询失败，仍展示上次查看的期次。
              <button type="button" className="stage-btn stage-btn--accent" onClick={onRetry}>
                重试查询
              </button>
            </span>
          )}
          {preview ? (
            <p className="stage-filter-notice" role="status">{PREVIEW_DISCLAIMER_TEXT}</p>
          ) : (
            <p className="stage-hint-text">
              {renderMode === '3d'
                ? '轻点任意三维号球联动同区频次与历史开奖；桌面端可轻拖微调视角，按 Esc 取消联动。'
                : renderFallbackReason === 'no-webgl'
                  ? '当前设备不支持 WebGL，已自动切换为二维立体号球视图，点击号球完整支持双向联动。'
                  : renderFallbackReason === 'context-lost'
                    ? '图形上下文已断开，已平滑降级为二维立体号球视图，点击号球继续交互。'
                    : '当前为二维立体号球视图，点击任意号球联动同区频次与历史开奖，按 Esc 取消联动。'}
            </p>
          )}
        </div>

        <div className="stage-controls" role="toolbar" aria-label="舞台控制栏">
          {!preview && (
            <div className="stage-nav-group">
              <button
                type="button"
                className="stage-btn"
                onClick={onStepPrev}
                disabled={!canStepPrev || isLoading}
                title="查看更早一期（本页下一行）"
              >
                上一期
              </button>
              <button
                type="button"
                className="stage-btn"
                onClick={onStepNext}
                disabled={!canStepNext || isLoading}
                title="查看更新一期（本页上一行）"
              >
                下一期
              </button>
              {!isLatest && latestDraw && (
                <button
                  type="button"
                  className="stage-btn stage-btn--accent"
                  onClick={onReturnLatest}
                >
                  回到最新期
                </button>
              )}
            </div>
          )}
          <div className="stage-mode-group">
            <button
              type="button"
              className="stage-btn stage-btn--subtle"
              onClick={onToggleRenderMode}
              disabled={renderMode === '2d' && !webglSupported}
              aria-pressed={renderMode === '3d'}
              title={
                !webglSupported
                  ? '当前浏览器不支持 WebGL，已保持二维立体视图'
                  : '切换三维与二维立体视图'
              }
            >
              {renderMode === '3d' ? '3D 视图' : '2D 视图'}
            </button>
            <button
              type="button"
              className="stage-btn stage-btn--subtle"
              onClick={onToggleReducedMotion}
              aria-pressed={reducedMotion}
              title="在标准动效与精简动效之间切换"
            >
              {reducedMotion ? '精简动效' : '标准动效'}
            </button>
          </div>
        </div>
      </div>

      <div className="stage-canvas-frame">
        {!focusedDraw ? (
          <div className="stage-skeleton" aria-label="开奖舞台加载中">
            <div className="stage-skeleton-balls">
              {Array.from({ length: 7 }, (_, i) => (
                <span key={i} className="stage-skeleton-sphere" />
              ))}
            </div>
          </div>
        ) : renderMode === '3d' ? (
          <LotteryStage3D
            draw={focusedDraw}
            type={type}
            selectedBall={selectedBall}
            overlapNumbers={overlapNumbers}
            reducedMotion={reducedMotion}
            onSelectBall={onSelectBall}
            onContextLost={onWebGLContextLost}
          />
        ) : (
          <LotteryStage2D
            draw={focusedDraw}
            type={type}
            selectedBall={selectedBall}
            overlapNumbers={overlapNumbers}
            reducedMotion={reducedMotion}
            onSelectBall={onSelectBall}
          />
        )}

        {hasOverlap && focusedDraw && (
          <div className="stage-overlap-pill" aria-live="polite">
            与上一聚焦期同区重号：
            {[...overlapNumbers.front].map((n) => `${meta.front.label}${n}`).concat(
              [...overlapNumbers.back].map((n) => `${meta.back.label}${n}`)
            ).join('、')}
          </div>
        )}
      </div>

      {/* 语义化无障碍号码交互条：与三维画布完全同步，支持键盘操作 */}
      {focusedDraw && (
        <div className="stage-a11y-strip" role="group" aria-label={preview ? "模拟号球选择条" : `第 ${focusedDraw.issue} 期号码联动选择条`}>
          {preview ? (
            <div className="stage-preview-actions">
              <span className="stage-badge">模拟组合</span>
              <button type="button" className="stage-btn stage-btn--accent" onClick={onClosePreview}>
                返回真实开奖
              </button>
            </div>
          ) : (
            <span className="stage-a11y-label">本期号球</span>
          )}
          <div className={`stage-a11y-pills stage-a11y-pills--${type}`}>
            {focusedDraw.front.map((num) => {
              const active = isSameSelectedBall({ zone: 'front', number: num }, selectedBall);
              return (
                <button
                  key={`a11y-front-${num}`}
                  type="button"
                  className={`a11y-ball-pill a11y-ball-pill--${type}-front ${active ? 'is-selected' : ''}`}
                  aria-pressed={active}
                  onClick={() => onSelectBall({ zone: 'front', number: num })}
                >
                  <span className="sr-only">{meta.front.label}</span>
                  {num}
                </button>
              );
            })}
            <span className="stage-a11y-sep" aria-hidden="true">
              +
            </span>
            {focusedDraw.back.map((num, idx) => {
              const active = isSameSelectedBall({ zone: 'back', number: num }, selectedBall);
              return (
                <button
                  key={`a11y-back-${num}`}
                  type="button"
                  className={[
                    'a11y-ball-pill',
                    `a11y-ball-pill--${type}-back`,
                    idx === 0 ? 'is-back-start' : '',
                    active ? 'is-selected' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-pressed={active}
                  onClick={() => onSelectBall({ zone: 'back', number: num })}
                >
                  <span className="sr-only">{meta.back.label}</span>
                  {num}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 联动洞察条 */}
      {ballInsight && (
        <div className="stage-insight-bar" role="status" aria-live="polite" data-testid="stage-insight-bar">
          <div className="stage-insight-main">
            <span className={`insight-chip insight-chip--${type}-${ballInsight.ball.zone}`}>
              已联动 · {ballInsight.label}
            </span>
            {!ballInsight.inFocusedDraw && focusedDraw ? (
              <span className="stage-insight-miss">
                {ballInsight.label} 未出现在第 {focusedDraw.issue} 期
              </span>
            ) : (
              <span className="stage-insight-hit">本期已开出</span>
            )}
            {ballInsight.hasStats ? (
              <span className="stage-insight-stats">
                筛选范围内出现 <strong>{ballInsight.count}</strong> 次（占比{' '}
                <strong>{ballInsight.rate}%</strong> · 同区第 <strong>{ballInsight.rank}</strong> /{' '}
                {ballInsight.totalInZone} 名）
              </span>
            ) : (
              <span className="stage-insight-stats stage-insight-stats--empty">
                当前筛选范围无匹配期次，暂无频次统计（排名 —）
              </span>
            )}
          </div>
          <div className="stage-insight-actions">
            {!ballInsight.inFocusedDraw && ballInsight.matchedRowsOnPage.length > 0 && (
              <button
                type="button"
                className="stage-btn stage-btn--accent"
                onClick={() => onFocusMatchedRow(ballInsight.matchedRowsOnPage[0])}
              >
                查看命中期次（第 {ballInsight.matchedRowsOnPage[0].issue} 期）
              </button>
            )}
            <button
              type="button"
              className="stage-btn stage-btn--clear"
              onClick={onClearSelection}
              aria-label={`取消联动 ${ballInsight.label}`}
            >
              取消联动 · {ballInsight.label} ×
            </button>
          </div>
        </div>
      )}

      {/* 本期真实结构指标栏 */}
      {metrics && (
        <dl className="stage-metrics" aria-label={preview ? "模拟组合结构指标" : "本期开奖结构指标"}>
          <div className="stage-metric-item">
            <dt>{meta.front.label}和值</dt>
            <dd>{metrics.frontSum}</dd>
          </div>
          <div className="stage-metric-item">
            <dt>{meta.front.label}奇偶比</dt>
            <dd>{metrics.oddEvenText}</dd>
          </div>
          <div className="stage-metric-item">
            <dt>三区间分布</dt>
            <dd>{metrics.bucketText}</dd>
          </div>
          <div className="stage-metric-item">
            <dt>前区跨度 / 连号</dt>
            <dd>
              {metrics.span} / {metrics.consecutiveGroups > 0 ? `${metrics.consecutiveGroups} 组` : '无连号'}
            </dd>
          </div>
          <div className="stage-metric-item">
            <dt>{meta.back.label}特征</dt>
            <dd>{metrics.backSummary}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
