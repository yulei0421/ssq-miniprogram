/**
 * 预测、分析与选号可复用 UI 组件集
 * 所有组件均通过 props 驱动，无隐式全局依赖，便于桌面端、移动端及 3D 新版接入。
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  COMPLIANCE_DISCLAIMER,
  PREDICTION_STRATEGIES,
  createPlaceholderSlots,
  formatCount,
  formatTicketCopyText,
  getLotteryMeta,
  getStrategyMeta,
  getTrendModesForLottery
} from './constants.mjs';

const FRONT_LINE_COLORS = ['#e11d48', '#f43f5e', '#fb7185', '#f97316', '#ea580c', '#be123c'];
const BACK_LINE_COLORS = ['#2365c8', '#0ea5e9'];
const DLT_FRONT_COLORS = ['#1d4ed8', '#0284c7', '#0891b2', '#4f46e5', '#2563eb'];
const DLT_BACK_COLORS = ['#a65a00', '#dd8712'];

const UI_ICONS = {
  dice: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  sparkles: (
    <path d="M12 3 14.2 8.8 20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" />
  ),
  trend: (
    <>
      <path d="M3 17 9 11l4 4 8-8" />
      <path d="M15 7h6v6" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </>
  ),
  bookmark: (
    <path d="M6 4h12a1 1 0 0 1 1 1v16l-7-4-7 4V5a1 1 0 0 1 1-1z" />
  ),
  refresh: (
    <path d="M4 10a8 8 0 1 1 1 7M4 4v6h6" />
  ),
  trash: (
    <>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M6 6l1 14h10l1-14" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z" />
      <path d="M12 8v4m0 4v.4" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v5m0 3.2v.3" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  flame: (
    <path d="M12 3c2.5 3.2 6 5.8 6 10a6 6 0 1 1-12 0c0-2.5 1.3-4.7 3-6.4-.1 1.7.7 2.8 1.8 3.2C10.5 7.4 11.1 5.2 12 3z" />
  )
};

export function PredictionIcon({ name, size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {UI_ICONS[name]}
    </svg>
  );
}

/**
 * 统一卡片标题栏（公共组件，消除重复头部结构）
 */
export function SectionHeader({ icon, title, badge, badgeTone = 'blue', right, subtitle }) {
  return (
    <div className="pred-card-head">
      <div className="pred-card-title-row">
        <div className="pred-card-title-group">
          <h2>
            {icon && <PredictionIcon name={icon} size={18} />}
            <span>{title}</span>
          </h2>
          {badge && <span className={`pred-pill pred-pill-${badgeTone}`}>{badge}</span>}
        </div>
        {right && <div className="pred-card-right">{right}</div>}
      </div>
      {subtitle && <p className="pred-card-sub">{subtitle}</p>}
    </div>
  );
}

/**
 * 统一分段切换控件（用于策略切换、走势图模式切换等）
 */
export function SegmentedControl({ options, value, onChange, ariaLabel, compact = false }) {
  return (
    <div
      className={`pred-segmented${compact ? ' is-compact' : ''}`}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((opt) => (
        <button
          key={opt.key}
          type="button"
          aria-pressed={value === opt.key}
          onClick={() => onChange(opt.key)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/**
 * 统一号码球展示组件（支持双色球 6+1 / 大乐透 5+2、占位态与入场动效）
 */
export function LotteryBalls({
  front = [],
  back = [],
  type = 'ssq',
  size = 'md',
  animated = false,
  placeholder = false,
  showZoneLabels = false
}) {
  const meta = getLotteryMeta(type);
  const placeholders = useMemo(() => createPlaceholderSlots(type), [type]);
  const frontItems = placeholder
    ? placeholders.front
    : front.map((label, idx) => ({ id: `f-${idx}-${label}`, label }));
  const backItems = placeholder
    ? placeholders.back
    : back.map((label, idx) => ({ id: `b-${idx}-${label}`, label }));

  return (
    <div className={`pred-balls pred-balls-${size}${showZoneLabels ? ' has-labels' : ''}`}>
      <div className="pred-zone front">
        {showZoneLabels && <span className="pred-zone-label">{meta.frontLabel}</span>}
        <div className="pred-zone-list">
          {frontItems.map((item, idx) => (
            <span
              key={item.id}
              className={`pred-ball${placeholder ? ' is-placeholder' : ' is-solid'}${animated ? ' is-pop' : ''}`}
              style={animated ? { animationDelay: `${idx * 45}ms` } : undefined}
            >
              {item.label}
            </span>
          ))}
        </div>
      </div>
      <div className="pred-zone back">
        {showZoneLabels && <span className="pred-zone-label">{meta.backLabel}</span>}
        <div className="pred-zone-list">
          {backItems.map((item, idx) => (
            <span
              key={item.id}
              className={`pred-ball${placeholder ? ' is-placeholder' : ' is-solid'}${animated ? ' is-pop' : ''}`}
              style={animated ? { animationDelay: `${(frontItems.length + idx) * 45}ms` } : undefined}
            >
              {item.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * 单注号码形态指标条（和值、奇偶、大小、三区、可选跨度）
 */
export function TicketMetrics({ metrics, showSpan = false }) {
  if (!metrics) return null;
  const items = [
    { label: '和值', value: metrics.sum },
    { label: '奇偶', value: metrics.oddEvenText },
    { label: '大小', value: metrics.bigSmallText },
    { label: '三区', value: metrics.zoneText }
  ];
  if (showSpan) {
    items.push({ label: '跨度', value: metrics.span });
  }
  return (
    <div className="pred-metrics" aria-label="号码形态特征">
      {items.map((item) => (
        <span key={item.label} className="pred-metric-chip">
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </span>
      ))}
    </div>
  );
}

/**
 * 显著合规免责声明横幅（强制展示“历史统计不保证未来结果”）
 */
export function DisclaimerNotice({ compact = false }) {
  return (
    <aside
      className={`pred-disclaimer${compact ? ' is-compact' : ''}`}
      role="note"
      aria-label="数据合规提示"
    >
      <PredictionIcon name="shield" size={16} />
      <p>
        <strong>{COMPLIANCE_DISCLAIMER.short}</strong>
        {!compact && `：${COMPLIANCE_DISCLAIMER.full.replace(`${COMPLIANCE_DISCLAIMER.short}。`, '')}`}
      </p>
    </aside>
  );
}

/**
 * 统一加载 / 未就绪 / 错误 / 空态反馈面板
 */
export function PredictionStatusCard({
  status,
  error,
  emptyTitle = '暂无接口返回数据',
  emptyDetail = '预测分析接口尚未返回该模块数据，请稍后重试。',
  loadingText = '正在获取统计分析与选号数据…',
  onRetry,
  compact = false
}) {
  if (status === 'loading') {
    return (
      <div role="status" className={`pred-state loading${compact ? ' is-compact' : ''}`}>
        <span>{loadingText}</span>
      </div>
    );
  }

  if (status === 'error' && error) {
    const isNotReady = error.kind === 'not_ready';
    return (
      <div role="alert" className={`pred-state is-error${compact ? ' is-compact' : ''}`}>
        <PredictionIcon name="alert" size={24} />
        <h3>{isNotReady ? '预测接口暂未就绪' : '数据获取失败'}</h3>
        <p>{error.message}</p>
        {error.detail && <p className="pred-state-detail">{error.detail}</p>}
        {onRetry && (
          <button type="button" className="primary pred-retry-btn" onClick={onRetry}>
            <PredictionIcon name="refresh" size={15} />
            重试加载
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`pred-state is-empty${compact ? ' is-compact' : ''}`}>
      <PredictionIcon name="alert" size={22} />
      <h3>{emptyTitle}</h3>
      <p>{emptyDetail}</p>
      {onRetry && (
        <button type="button" className="pred-ghost-btn" onClick={onRetry}>
          <PredictionIcon name="refresh" size={15} />
          刷新重试
        </button>
      )}
    </div>
  );
}

/**
 * 智能随机选号（历史排重）卡片
 */
export function RandomPickerSection({
  type,
  totalIssues,
  ticket,
  status,
  error,
  refreshing,
  onGenerate,
  onCopy,
  onSave,
  onPreview,
  isSaved
}) {
  const meta = getLotteryMeta(type);
  if (status !== 'success' || refreshing || ticket?.lotteryType !== type) ticket = null;
  const subtitle = totalIssues
    ? `由后端比对全部 ${formatCount(totalIssues)} 期已收录历史开奖，自动过滤历史上已出现的完全重复组合`
    : `基于 ${meta.name} 已收录历史开奖执行组合排重`;

  return (
    <section className="panel pred-card" aria-label="智能随机选号">
      <SectionHeader
        icon="dice"
        title="智能随机选号"
        badge="历史排重"
        badgeTone="blue"
        subtitle={subtitle}
      />

      {status === 'error' && !ticket ? (
        <PredictionStatusCard status="error" error={error} onRetry={onGenerate} compact />
      ) : (
        <>
          <div className="pred-stage" aria-busy={status === 'loading' || refreshing}>
            {status === 'loading' && !ticket ? (
              <div className="pred-stage-loading" role="status">
                <LotteryBalls type={type} size="lg" placeholder />
                <span className="muted">正在请求排重随机组合…</span>
              </div>
            ) : ticket ? (
              <LotteryBalls
                key={ticket.front.join('-') + '|' + ticket.back.join('-')}
                front={ticket.front}
                back={ticket.back}
                type={type}
                size="lg"
                animated
                showZoneLabels
              />
            ) : (
              <div className="pred-stage-loading">
                <LotteryBalls type={type} size="lg" placeholder showZoneLabels />
                <span className="muted">接口暂未返回随机排重组合，点击下方按钮重新获取</span>
              </div>
            )}
          </div>

          {ticket && <TicketMetrics metrics={ticket.metrics} showSpan />}

          <div className="pred-action-bar">
            <button
              type="button"
              className="primary pred-action-main"
              disabled={status === 'loading' || refreshing}
              onClick={onGenerate}
            >
              <PredictionIcon name="refresh" size={16} />
              {status === 'loading' || refreshing ? '正在生成…' : ticket ? '换一组随机号码' : '获取随机号码'}
            </button>
            {ticket && (
              <>
                <button
                  type="button"
                  className="pred-ghost-btn"
                  onClick={() => onCopy(formatTicketCopyText(ticket.front, ticket.back, type))}
                >
                  <PredictionIcon name="copy" size={15} />
                  复制号码
                </button>
                <button type="button" className="pred-ghost-btn" onClick={() => onPreview(ticket, 'random')}>
                  舞台预览
                </button>
                <button
                  type="button"
                  className={`pred-ghost-btn${isSaved ? ' is-saved' : ''}`}
                  onClick={() => onSave(ticket, 'random')}
                >
                  <PredictionIcon name="bookmark" size={15} />
                  {isSaved ? '已入篮' : '加入选号篮'}
                </button>
              </>
            )}
          </div>

        </>
      )}
    </section>
  );
}

/**
 * 轻量算法统计推荐卡片（均衡加权 / 热号追击 / 冷号回补）
 */
export function StrategyPredictSection({
  type,
  activeStrategy,
  onSelectStrategy,
  ticket,
  status,
  error,
  refreshing,
  onRecalculate,
  onCopy,
  onSave,
  onPreview,
  isSaved
}) {
  if (ticket?.strategy !== activeStrategy || ticket?.lotteryType !== type || status !== 'success' || refreshing) ticket = null;
  const strategy = getStrategyMeta(activeStrategy);
  return (
    <section className="panel pred-card" aria-label="统计模型算法推荐">
      <SectionHeader
        icon="sparkles"
        title="轻量算法统计推荐"
        badge="统计学模型"
        badgeTone="slate"
        subtitle="基于历史频次、遗漏周期、状态转移统计与常见形态区间计算，仅供数据观察参考"
      />

      <SegmentedControl
        options={PREDICTION_STRATEGIES}
        value={activeStrategy}
        onChange={onSelectStrategy}
        ariaLabel="选择统计推荐策略"
      />

      <div className="pred-action-bar pred-action-bar-tight">
        <button
          type="button"
          className="pred-dark-btn pred-action-main"
          disabled={status === 'loading' || refreshing}
          onClick={() => onRecalculate(activeStrategy)}
        >
          <PredictionIcon name="sparkles" size={16} />
          {status === 'loading' || refreshing ? '正在运算…' : ticket ? '重新计算推荐' : '开始算法运算'}
        </button>
        {ticket && (
          <>
            <button
              type="button"
              className="pred-ghost-btn"
              onClick={() => onCopy(formatTicketCopyText(ticket.front, ticket.back, type))}
            >
              <PredictionIcon name="copy" size={15} />
              复制号码
            </button>
            <button type="button" className="pred-ghost-btn" onClick={() => onPreview(ticket, ticket.strategy)}>
              舞台预览
            </button>
            <button
              type="button"
              className={`pred-ghost-btn${isSaved ? ' is-saved' : ''}`}
              onClick={() => onSave(ticket, ticket.strategy)}
            >
              <PredictionIcon name="bookmark" size={15} />
              {isSaved ? '已入篮' : '加入选号篮'}
            </button>
          </>
        )}
      </div>

      {status === 'loading' && !ticket ? (
        <PredictionStatusCard status="loading" loadingText="正在请求统计模型推荐…" compact />
      ) : status === 'error' && !ticket ? (
        <PredictionStatusCard
          status="error"
          error={error}
          onRetry={() => onRecalculate(activeStrategy)}
          compact
        />
      ) : ticket ? (
        <div className="pred-result-box">
          <div className="pred-result-head">
            <span className="pred-result-badge">{strategy.label}</span>
            <span className="muted">跨度 {ticket.metrics.span}</span>
          </div>

          <LotteryBalls
            key={`${activeStrategy}-${ticket.front.join('-')}|${ticket.back.join('-')}`}
            front={ticket.front}
            back={ticket.back}
            type={type}
            size="md"
            animated
          />

          <TicketMetrics metrics={ticket.metrics} />

          <p className="pred-strategy-desc">{strategy.summary}</p>
        </div>
      ) : (
        <PredictionStatusCard
          status="empty"
          emptyTitle="暂未返回该策略组合"
          emptyDetail="当前接口未返回该策略的推荐组合，请点击「开始算法运算」重新请求。"
          onRetry={() => onRecalculate(activeStrategy)}
          compact
        />
      )}
    </section>
  );
}

/**
 * 本地持久化选号篮（收藏夹）
 */
export function SavedTicketBasket({ type, tickets, onCopy, onRemove, onClear, onPreview }) {
  const meta = getLotteryMeta(type);
  return (
    <section className="panel pred-card" aria-label="本地选号篮">
      <SectionHeader
        icon="bookmark"
        title={`${meta.shortName}本地选号篮`}
        badge={`已保存 ${tickets.length} 注`}
        badgeTone="amber"
        subtitle="按彩种保存在当前浏览器，最多保留 30 注模拟组合"
        right={tickets.length > 0 && (
          <button type="button" className="pred-text-btn" onClick={onClear}>
            <PredictionIcon name="trash" size={14} />
            清空全部
          </button>
        )}
      />

      {tickets.length ? (
        <ul className="pred-basket-list">
          {tickets.map((item) => (
            <li key={item.id} className="pred-basket-item">
              <div className="pred-basket-top">
                <span className="pred-pill pred-pill-slate">{item.sourceLabel}</span>
                <span className="muted">
                  和值 {item.metrics.sum} · 奇偶 {item.metrics.oddEvenText} · 跨度 {item.metrics.span}
                </span>
              </div>
              <div className="pred-basket-body">
                <LotteryBalls front={item.front} back={item.back} type={type} size="sm" />
                <div className="pred-basket-actions">
                  <button type="button" className="pred-mini-btn" onClick={() => onPreview(item, item.source)}>
                    舞台预览
                  </button>
                  <button
                    type="button"
                    className="pred-mini-btn"
                    onClick={() => onCopy(formatTicketCopyText(item.front, item.back, type))}
                  >
                    <PredictionIcon name="copy" size={14} />
                    复制
                  </button>
                  <button
                    type="button"
                    className="pred-mini-btn is-danger"
                    aria-label="删除该注选号"
                    onClick={() => onRemove(item.id)}
                  >
                    <PredictionIcon name="trash" size={14} />
                    移除
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="pred-basket-empty">
          尚未收藏选号。可在上方获取随机排重或统计模型推荐后，点击「加入选号篮」暂存对比。
        </div>
      )}
    </section>
  );
}

function TrendAxis({ zone, label, ticks, getY, height }) {
  return (
    <svg className="pred-trend-axis" width="32" height={height} aria-hidden="true">
      <g textAnchor="middle" className={`pred-axis-${zone}`}>
        <text x="16" y="13" className="pred-axis-cap">{label}</text>
        {ticks.map(value => (
          <text key={value} x="16" y={getY(value) + 4}>{value}</text>
        ))}
      </g>
    </svg>
  );
}

/**
 * 近期双轴折线走势图（SVG 实现，高分屏清晰且支持点击/聚焦查看当期开奖明细）
 */
export function TrendChartSvg({
  type,
  draws = [],
  mode = 'all',
  onModeChange,
  trendCount = 20,
  onTrendCountChange = null,
  source = 'prediction',
  loading = false,
  error = '',
  onRetry
}) {
  const meta = getLotteryMeta(type);
  const modeOptions = useMemo(() => getTrendModesForLottery(type), [type]);
  const [selectedIdx, setSelectedIdx] = useState(null);

  const ordered = useMemo(() => [...draws].slice(0, trendCount).reverse(), [draws, trendCount]);
  const activeIndex = selectedIdx !== null && selectedIdx < ordered.length
    ? selectedIdx
    : ordered.length - 1;
  const focusedDraw = ordered[activeIndex] || null;

  // 保持可点击列宽；期数增加时只延长横轴，避免把图表纵向拉高。
  const wrapRef = useRef(null);
  const [visibleWidth, setVisibleWidth] = useState(0);
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const measure = () => setVisibleWidth(wrap.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [ordered.length, loading, error]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || activeIndex < 0) return;
    const hit = wrap.querySelectorAll('.pred-trend-hit')[activeIndex];
    if (!hit) return;
    const bounds = wrap.getBoundingClientRect();
    const target = hit.getBoundingClientRect();
    if (target.right > bounds.right || target.left < bounds.left) {
      wrap.scrollLeft += target.left + target.width / 2 - bounds.left - bounds.width / 2;
    }
  }, [activeIndex, visibleWidth, mode]);

  const minWidth = Math.max(620, ordered.length * 28 + 40);
  const width = Math.max(visibleWidth, minWidth);
  const height = 270;
  const pad = { top: 26, right: 20, bottom: 34, left: 20 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const getX = (idx) => ordered.length <= 1
    ? pad.left + plotW / 2
    : pad.left + (idx / (ordered.length - 1)) * plotW;
  const getFrontY = (val) => pad.top + ((meta.frontMax - val) / (meta.frontMax - 1)) * plotH;
  const getBackY = (val) => pad.top + ((meta.backMax - val) / (meta.backMax - 1)) * plotH;

  const frontTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(1 + (meta.frontMax - 1) * r));
  const backTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(1 + (meta.backMax - 1) * r));
  const gridY = mode === 'blue' ? backTicks.map(getBackY) : frontTicks.map(getFrontY);
  const xLabelStep = Math.max(1, Math.ceil(80 * (ordered.length - 1) / plotW));

  return (
    <section className="panel pred-card" aria-label="近期双轴走势图">
      <SectionHeader
        icon="trend"
        title="近期走势分析"
        subtitle={`最近 ${ordered.length || trendCount} 期${meta.frontLabel}（1-${meta.frontMax}）与${meta.backLabel}（1-${meta.backMax}）双轴趋势${source === 'history' ? ' · 来自本地历史档案' : ''}`}
        right={
          <div className="pred-trend-controls">
            {onTrendCountChange && (
              <SegmentedControl
                options={[
                  { key: 20, label: '近20期' },
                  { key: 30, label: '近30期' },
                  { key: 50, label: '近50期' }
                ]}
                value={trendCount}
                onChange={onTrendCountChange}
                ariaLabel="切换走势期数"
                compact
              />
            )}
            <SegmentedControl
              options={modeOptions}
              value={mode}
              onChange={onModeChange}
              ariaLabel="切换走势图显示分区"
              compact
            />
          </div>
        }
      />

      {loading ? (
        <PredictionStatusCard status="loading" loadingText={`正在加载近 ${trendCount} 期走势…`} compact />
      ) : error ? (
        <PredictionStatusCard
          status="error"
          error={{ kind: 'network', message: error, detail: `无法绘制近 ${trendCount} 期走势图` }}
          onRetry={onRetry}
          compact
        />
      ) : ordered.length === 0 ? (
        <PredictionStatusCard
          status="empty"
          emptyTitle="暂无近期走势数据"
          emptyDetail={`未获取到近 ${trendCount} 期历史开奖记录。`}
          onRetry={onRetry}
          compact
        />
      ) : (
        <>
          {visibleWidth > 0 && visibleWidth < minWidth && (
            <p className="pred-trend-hint">左右滑动查看各期走势，点选查看号码</p>
          )}
          <div className="pred-trend-frame">
            {mode !== 'blue' && (
              <TrendAxis zone="front" label={meta.frontLabel} ticks={frontTicks} getY={getFrontY} height={height} />
            )}
            <div className="pred-trend-wrap" ref={wrapRef}>
              <svg
                className="pred-trend-svg" width={width} height={height}
                role="group"
                aria-label={`${meta.name}最近${ordered.length}期双轴走势图`}
              >
                {gridY.map((y, i) => (
                  <line
                    key={y}
                    x1={0}
                    x2={width}
                    y1={y}
                    y2={y}
                    stroke="#e0e5ed"
                    strokeDasharray={i === 0 ? undefined : '4 3'}
                  />
                ))}

                {focusedDraw && (
                  <line
                    x1={getX(activeIndex)}
                    x2={getX(activeIndex)}
                    y1={pad.top}
                    y2={height - pad.bottom}
                    stroke="#94a3b8"
                    strokeDasharray="3 3"
                    opacity="0.6"
                  />
                )}

                {mode !== 'blue' && Array.from({ length: meta.frontCount }, (_, pos) => {
                  const points = ordered
                    .map((row, idx) => {
                      const val = Number(row.front[pos]);
                      return Number.isFinite(val) ? `${getX(idx)},${getFrontY(val)}` : null;
                    })
                    .filter(Boolean)
                    .join(' ');
                  const color = type === 'dlt' ? DLT_FRONT_COLORS[pos] : FRONT_LINE_COLORS[pos];
                  return (
                    <g key={`f-line-${pos}`}>
                      <polyline
                        fill="none"
                        stroke={color}
                        strokeWidth={mode === 'red' ? 1.9 : 1.3}
                        points={points}
                      />
                      {ordered.map((row, idx) => {
                        const val = Number(row.front[pos]);
                        if (!Number.isFinite(val)) return null;
                        return (
                          <circle
                            key={`f-pt-${pos}-${idx}`}
                            cx={getX(idx)}
                            cy={getFrontY(val)}
                            r={idx === activeIndex ? 3.5 : (mode === 'red' ? 2.5 : 1.9)}
                            fill={color}
                          />
                        );
                      })}
                    </g>
                  );
                })}

                {mode !== 'red' && Array.from({ length: meta.backCount }, (_, bPos) => {
                  const points = ordered
                    .map((row, idx) => {
                      const val = Number(row.back[bPos] ?? row.back[0]);
                      return Number.isFinite(val) ? `${getX(idx)},${getBackY(val)}` : null;
                    })
                    .filter(Boolean)
                    .join(' ');
                  const color = type === 'dlt' ? DLT_BACK_COLORS[bPos] : BACK_LINE_COLORS[bPos];
                  return (
                    <g key={`b-line-${bPos}`}>
                      <polyline
                        fill="none"
                        stroke={color}
                        strokeWidth="2.2"
                        strokeDasharray={bPos === 0 ? '6 4' : '2 3'}
                        points={points}
                      />
                      {ordered.map((row, idx) => {
                        const val = Number(row.back[bPos] ?? row.back[0]);
                        if (!Number.isFinite(val)) return null;
                        const cx = getX(idx);
                        const cy = getBackY(val);
                        const r = idx === activeIndex ? 4.8 : 3.8;
                        return (
                          <polygon
                            key={`b-pt-${bPos}-${idx}`}
                            points={`${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`}
                            fill={color}
                          />
                        );
                      })}
                    </g>
                  );
                })}

                {ordered.map((row, idx) => {
                  const x = getX(idx);
                  const hitWidth = ordered.length > 1 ? plotW / (ordered.length - 1) : plotW;
                  return (
                    <g key={`x-${row.issue || idx}`}>
                      {((ordered.length - 1 - idx) % xLabelStep === 0) && (
                        <text x={x} y={height - 15} textAnchor="middle" className="pred-axis-x">
                          {String(row.issue).slice(-3)}期
                        </text>
                      )}
                      <rect
                        x={x - hitWidth / 2}
                        y={pad.top}
                        width={hitWidth}
                        height={plotH}
                        fill="transparent"
                        className="pred-trend-hit"
                        role="button"
                        aria-pressed={idx === activeIndex}
                        tabIndex={idx === activeIndex ? 0 : -1}
                        aria-label={`查看第 ${row.issue} 期`}
                        onKeyDown={event => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedIdx(idx);
                            return;
                          }
                          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                          event.preventDefault();
                          const next = idx + (event.key === 'ArrowLeft' ? -1 : 1);
                          if (ordered[next]) {
                            setSelectedIdx(next);
                            event.currentTarget.closest('svg').querySelectorAll('.pred-trend-hit')[next].focus();
                          }
                        }}
                        onFocus={() => setSelectedIdx(idx)}
                        onPointerEnter={event => {
                          if (event.pointerType === 'mouse') setSelectedIdx(idx);
                        }}
                        onClick={() => setSelectedIdx(idx)}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
            {mode !== 'red' && (
              <TrendAxis zone="back" label={meta.backLabel} ticks={backTicks} getY={getBackY} height={height} />
            )}
          </div>

          {focusedDraw && (
            <div className="pred-trend-focus" aria-live="polite">
              <div className="pred-trend-focus-meta">
                <button type="button" className="pred-mini-btn" disabled={activeIndex === 0}
                  onClick={() => setSelectedIdx(activeIndex - 1)}>上一期</button>
                <button type="button" className="pred-mini-btn" disabled={activeIndex === ordered.length - 1}
                  onClick={() => setSelectedIdx(activeIndex + 1)}>下一期</button>
                <strong>第 {focusedDraw.issue} 期</strong>
                {focusedDraw.date && <time dateTime={focusedDraw.date}>{focusedDraw.date}</time>}
              </div>
              <LotteryBalls front={focusedDraw.front} back={focusedDraw.back} type={type} size="sm" />
            </div>
          )}
        </>
      )}
    </section>
  );
}

/**
 * 后区/蓝球综合深度分析与马尔可夫链状态转移面板
 */
export function BackAnalysisSection({ type, backAnalysis, markov, status, error, onRetry }) {
  const meta = getLotteryMeta(type);

  return (
    <section className="panel pred-card" aria-label={`${meta.backLabel}综合深度分析`}>
      <SectionHeader
        icon="sparkles"
        title={`${meta.backLabel}综合深度分析`}
        badge="加权统计模型"
        badgeTone="blue"
        subtitle="基于历史出现频次（60%）与当前遗漏周期（40%）综合评估"
      />

      {status === 'loading' && !backAnalysis ? (
        <PredictionStatusCard status="loading" loadingText={`正在加载${meta.backLabel}深度分析…`} compact />
      ) : status === 'error' && !backAnalysis ? (
        <PredictionStatusCard status="error" error={error} onRetry={onRetry} compact />
      ) : !backAnalysis ? (
        <PredictionStatusCard
          status="empty"
          emptyTitle={`暂无${meta.backLabel}分析数据`}
          emptyDetail="预测接口未返回该项分析字段，请稍后重试。"
          onRetry={onRetry}
          compact
        />
      ) : (
        <>
          <div className="pred-summary-grid">
            <div className="pred-summary-box">
              <span className="pred-summary-label">历史高频热号</span>
              <strong className="pred-summary-ball">{backAnalysis.hotBall}</strong>
              <span className="pred-summary-sub">
                {backAnalysis.hotCount !== null ? `累计出现 ${backAnalysis.hotCount} 次` : '历史统计'}
              </span>
            </div>
            <div className="pred-summary-box">
              <span className="pred-summary-label">当前遗漏最长</span>
              <strong className="pred-summary-ball is-cold">{backAnalysis.coldBall}</strong>
              <span className="pred-summary-sub">
                {backAnalysis.coldOmit !== null ? `已遗漏 ${backAnalysis.coldOmit} 期` : '遗漏统计'}
              </span>
            </div>
            <div className="pred-summary-box is-highlight">
              <span className="pred-summary-label">模型综合参考</span>
              <strong className={`pred-summary-ball is-rec${type === 'dlt' ? ' is-compact' : ''}`}>
                {backAnalysis.recommendedBall}
              </strong>
              <span className="pred-summary-sub">统计评分 {backAnalysis.recommendedScore}</span>
            </div>
          </div>

          {backAnalysis.reason && (
            <div className="pred-reason-box">
              <strong>模型说明：</strong>
              {backAnalysis.reason}
            </div>
          )}

          {markov && (
            <div className="pred-markov-box">
              <div className="pred-markov-head">
                <h3>马尔可夫链状态转移统计</h3>
                <span className="pred-markov-val">参考 {markov.predicted}</span>
              </div>
              <p className="pred-markov-desc">
                上期{meta.backLabel}为 <strong>{markov.lastBack}</strong>，历史上其后常见衔接{' '}
                <strong>{markov.predicted}</strong>（历史转移占比 {markov.probability}%）
              </p>
              {markov.topCandidates?.length > 0 && (
                <div className="pred-markov-chips">
                  {markov.topCandidates.map((cand) => (
                    <span key={cand.ball} className="pred-pill pred-pill-blue">
                      {cand.label}号 · 占比 {cand.prob}%
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/**
 * 1-16 / 1-12 号后区遗漏与频次全景网格
 */
export function BackOmitGridSection({ type, backAnalysis, status, error, onRetry }) {
  const meta = getLotteryMeta(type);
  const backMax = backAnalysis?.backMax || meta.backMax;
  const highOmitLine = backAnalysis?.highOmitLine ?? meta.backHighOmit;
  const gridList = backAnalysis?.gridList || [];

  return (
    <section className="panel pred-card" aria-label={`${meta.backLabel}遗漏全景`}>
      <SectionHeader
        icon="grid"
        title={`1-${backMax} 号${meta.backLabel}遗漏全景`}
        subtitle={`遗漏超过 ${highOmitLine} 期标红提示，进度条反映历史出现热度`}
      />

      {status === 'loading' && !gridList.length ? (
        <PredictionStatusCard status="loading" loadingText="正在加载遗漏全景网格…" compact />
      ) : status === 'error' && !gridList.length ? (
        <PredictionStatusCard status="error" error={error} onRetry={onRetry} compact />
      ) : !gridList.length ? (
        <PredictionStatusCard
          status="empty"
          emptyTitle="暂无遗漏全景数据"
          emptyDetail="接口暂未返回后区遗漏明细列表。"
          onRetry={onRetry}
          compact
        />
      ) : (
        <div className="pred-omit-grid">
          {gridList.map((item) => (
            <div key={item.ball} className={`pred-omit-cell${item.isHighOmit ? ' is-high' : ''}`}>
              <span className="pred-ball pred-ball-xs is-solid back">{item.label}</span>
              <span className={`pred-omit-val${item.isHighOmit ? ' is-hot' : ''}`}>
                遗漏 {item.omit} 期
              </span>
              <div className="pred-bar-track" aria-hidden="true">
                <div className="pred-bar-fill" style={{ width: `${item.widthPct}%` }} />
              </div>
              <span className="pred-omit-freq">频次 {item.count}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * 前区/红球冷热排行（Top 6）
 */
export function FrontRankSection({ type, frontAnalysis, status, error, onRetry }) {
  const meta = getLotteryMeta(type);
  const hotList = frontAnalysis?.hotList || [];
  const coldList = frontAnalysis?.coldList || [];
  const hasData = hotList.length > 0 || coldList.length > 0;

  return (
    <section className="panel pred-card" aria-label={`${meta.frontLabel}冷热排行`}>
      <SectionHeader
        icon="flame"
        title={`${meta.frontLabel}冷热排行（Top 6）`}
        subtitle={`近 50 期高频活跃${meta.frontLabel}与当前最长遗漏${meta.frontLabel}`}
      />

      {status === 'loading' && !hasData ? (
        <PredictionStatusCard status="loading" loadingText={`正在加载${meta.frontLabel}冷热排行…`} compact />
      ) : status === 'error' && !hasData ? (
        <PredictionStatusCard status="error" error={error} onRetry={onRetry} compact />
      ) : !hasData ? (
        <PredictionStatusCard
          status="empty"
          emptyTitle={`暂无${meta.frontLabel}冷热排行`}
          emptyDetail="接口暂未返回前区冷热排行明细。"
          onRetry={onRetry}
          compact
        />
      ) : (
        <div className="pred-rank-blocks">
          {hotList.length > 0 && (
            <div className="pred-rank-block">
              <h3>近 50 期活跃{meta.frontLabel}</h3>
              <div className="pred-rank-grid">
                {hotList.map((item) => (
                  <div key={`hot-${item.ball}`} className="pred-rank-chip">
                    <span className="pred-ball pred-ball-xs is-solid front">{item.label}</span>
                    <span className="pred-rank-meta">{item.recentCount}次</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {coldList.length > 0 && (
            <div className="pred-rank-block">
              <h3>当前遗漏最长{meta.frontLabel}</h3>
              <div className="pred-rank-grid">
                {coldList.map((item) => (
                  <div key={`cold-${item.ball}`} className="pred-rank-chip">
                    <span className="pred-ball pred-ball-xs is-solid front">{item.label}</span>
                    <span className="pred-rank-meta is-cold">遗漏{item.omit}期</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
