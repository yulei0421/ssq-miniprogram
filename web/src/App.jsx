import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLotteryPreferences } from '../prediction/index.mjs';
import { WORKSPACE_TABS, resolveStageState, scrollElementIntoView } from './lib/stagePreview.js';
import { PickWorkspace, AnalysisWorkspace } from './components/PredictionWorkspace.jsx';
import HeaderBar from './components/HeaderBar.jsx';
import DataNoticeModal from './components/DataNoticeModal.jsx';
import StageSection from './components/StageSection.jsx';
import FilterToolbar from './components/FilterToolbar.jsx';
import HistoryPanel from './components/HistoryPanel.jsx';
import FrequencyPanel from './components/FrequencyPanel.jsx';
import {
  EMPTY_FILTERS,
  computeBallInsight,
  computePresetRange,
  detectOverlapNumbers,
  isSameSelectedBall,
  validateFilters
} from './lib/lottery.js';
import { fetchHistoryData } from './lib/api.js';
import {
  getSystemReducedMotion,
  resolveInitialRenderMode
} from './lib/renderSupport.js';

export default function App() {
  const initialRender = useMemo(() => resolveInitialRenderMode(), []);

  const preferences = useLotteryPreferences();
  const { activeLottery: type, activeTab, setActiveLottery, setActiveTab } = preferences;
  const [previewTicket, setPreviewTicket] = useState(null);
  const [previewBall, setPreviewBall] = useState(null);
  const workspaceRef = useRef(null);
  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [validationError, setValidationError] = useState('');

  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [retryToken, setRetryToken] = useState(0);

  const [focusedDraw, setFocusedDraw] = useState(null);
  const [overlapNumbers, setOverlapNumbers] = useState(() => ({
    front: new Set(),
    back: new Set()
  }));
  const { isPreviewMode, displayDraw } = useMemo(
    () => resolveStageState({
      previewTicket: activeTab === 'pick' ? previewTicket : null, focusedDraw, type
    }), [activeTab, previewTicket, focusedDraw, type]
  );
  const [selectedBall, setSelectedBall] = useState(null);
  const [sortBy, setSortBy] = useState('number');
  const [noticeOpen, setNoticeOpen] = useState(false);

  const [renderMode, setRenderMode] = useState(initialRender.mode);
  const [webglSupported, setWebglSupported] = useState(initialRender.webglSupported);
  const [renderFallbackReason, setRenderFallbackReason] = useState(initialRender.reason);

  const [systemReducedMotion, setSystemReducedMotion] = useState(() => getSystemReducedMotion());
  const [manualReducedMotion, setManualReducedMotion] = useState(null);
  const reducedMotion = manualReducedMotion === null ? systemReducedMotion : manualReducedMotion;

  const [mobileSection, setMobileSection] = useState('history');
  const [isStageOutOfView, setIsStageOutOfView] = useState(false);

  const stageSectionRef = useRef(null);
  const focusedDrawRef = useRef(null);
  focusedDrawRef.current = focusedDraw;
  const previousTypeRef = useRef(type);

  const closePreview = useCallback(() => {
    setPreviewTicket(null);
    setPreviewBall(null);
  }, []);

  const showPreview = useCallback(ticket => {
    setPreviewTicket(ticket);
    setPreviewBall(null);
    requestAnimationFrame(() => {
      const stage = stageSectionRef.current;
      stage?.querySelector('.stage-btn--accent')?.focus({ preventScroll: true });
      scrollElementIntoView(stage, reducedMotion);
    });
  }, [reducedMotion]);

  function openWorkspace(tab) {
    setActiveTab(tab);
    if (tab !== 'history') {
      requestAnimationFrame(() => {
        const panel = workspaceRef.current;
        panel?.focus({ preventScroll: true });
        scrollElementIntoView(panel, reducedMotion);
      });
    }
  }

  useEffect(closePreview, [activeTab, closePreview]);

  // 监测舞台是否滚出可视区：仅在舞台滚出视口后才显现移动端底部浮动联动条
  useEffect(() => {
    const stageEl = stageSectionRef.current;
    if (!stageEl || typeof window === 'undefined') return undefined;

    if (typeof window.IntersectionObserver === 'function') {
      const observer = new window.IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setIsStageOutOfView(!entry.isIntersecting);
          }
        },
        { threshold: 0.16, rootMargin: '-56px 0px 0px 0px' }
      );
      observer.observe(stageEl);
      return () => observer.disconnect();
    }

    const handleScroll = () => {
      const rect = stageEl.getBoundingClientRect();
      setIsStageOutOfView(rect.bottom <= 56);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // 监听系统 prefers-reduced-motion 动态变化
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event) => {
      setSystemReducedMotion(Boolean(event.matches));
    };
    setSystemReducedMotion(Boolean(mq.matches));
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(handleChange);
      return () => mq.removeListener(handleChange);
    }
    return undefined;
  }, []);

  // 按 Esc 键取消当前球体联动（弹窗关闭状态下）
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !noticeOpen) {
        if (isPreviewMode) setPreviewBall(null);
        else setSelectedBall(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [noticeOpen, isPreviewMode]);

  // 请求真实历史开奖接口
  useEffect(() => {
    const controller = new AbortController();
    const isTypeSwitch = previousTypeRef.current !== type;
    previousTypeRef.current = type;

    setIsLoading(true);
    setError(null);

    fetchHistoryData({
      type,
      filters: appliedFilters,
      page,
      signal: controller.signal
    })
      .then((payload) => {
        if (controller.signal.aborted) return;
        setData(payload);
        setIsLoading(false);

        const defaultDraw = payload.rows[0] || payload.latest || null;
        if (isTypeSwitch || !focusedDrawRef.current) {
          setFocusedDraw(defaultDraw);
          setOverlapNumbers({ front: new Set(), back: new Set() });
        } else {
          // 有结果时让舞台跟随筛选和分页，空结果保留原期次并显示提示。
          const currentIssue = focusedDrawRef.current.issue;
          const stillOnPage = payload.rows.find((row) => row.issue === currentIssue);
          if (!stillOnPage && payload.rows.length > 0) {
            const nextDraw = payload.rows[0];
            setOverlapNumbers(detectOverlapNumbers(focusedDrawRef.current, nextDraw));
            setFocusedDraw(nextDraw);
          }
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setError(err);
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [type, appliedFilters, page, retryToken]);

  const focusNewDraw = useCallback((nextDraw) => {
    if (!nextDraw) return;
    setFocusedDraw((prev) => {
      if (prev && prev.issue === nextDraw.issue) return prev;
      setOverlapNumbers(detectOverlapNumbers(prev, nextDraw));
      return nextDraw;
    });
  }, []);

  const handleSelectBall = useCallback((ball) => {
    if (!ball) return;
    setSelectedBall((prev) => (isSameSelectedBall(prev, ball) ? null : ball));
  }, []);

  const handleStageBall = useCallback(ball => {
    if (isPreviewMode) {
      setPreviewBall(prev => isSameSelectedBall(prev, ball) ? null : ball);
    } else {
      handleSelectBall(ball);
      if (activeTab !== 'history') setActiveTab('history');
    }
  }, [activeTab, isPreviewMode, handleSelectBall, setActiveTab]);

  const handleClearSelection = useCallback(() => {
    setSelectedBall(null);
  }, []);

  const handleChangeType = useCallback(
    (nextType) => {
      if (nextType === type) return;
      closePreview();
      setActiveLottery(nextType);
      setIsLoading(true);
      setDraftFilters(EMPTY_FILTERS);
      setAppliedFilters(EMPTY_FILTERS);
      setPage(1);
      setValidationError('');
      setSelectedBall(null);
      setFocusedDraw(null);
      setOverlapNumbers({ front: new Set(), back: new Set() });
      setData(null);
      setError(null);
    },
    [type, setActiveLottery, closePreview]
  );

  const handleDraftChange = useCallback((nextDraft) => {
    setDraftFilters(nextDraft);
    setValidationError('');
  }, []);

  const handleSubmitFilters = useCallback(() => {
    const clean = {
      issue: draftFilters.issue.trim(),
      start: draftFilters.start,
      end: draftFilters.end
    };
    const errMsg = validateFilters(clean);
    if (errMsg) {
      setValidationError(errMsg);
      return;
    }
    setValidationError('');
    setDraftFilters(clean);
    setAppliedFilters(clean);
    setPage(1);
  }, [draftFilters]);

  const handleResetFilters = useCallback(() => {
    setValidationError('');
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setPage(1);
    setSelectedBall(null);
    if (data?.latest) {
      focusNewDraw(data.latest);
    }
  }, [data, focusNewDraw]);

  const handleApplyPreset = useCallback(
    (presetKey) => {
      const range = computePresetRange(data?.latest?.date, presetKey);
      const next = { issue: '', start: range.start, end: range.end };
      setValidationError('');
      setDraftFilters(next);
      setAppliedFilters(next);
      setPage(1);
    },
    [data]
  );

  const handleRetry = useCallback(() => {
    setRetryToken((token) => token + 1);
  }, []);

  const handleToggleRenderMode = useCallback(() => {
    setRenderMode((prev) => {
      if (prev === '3d') {
        setRenderFallbackReason('manual-2d');
        return '2d';
      }
      if (!webglSupported) return '2d';
      setRenderFallbackReason('manual-3d');
      return '3d';
    });
  }, [webglSupported]);

  const handleWebGLContextLost = useCallback(() => {
    setWebglSupported(false);
    setRenderMode('2d');
    setRenderFallbackReason('context-lost');
  }, []);

  const handleToggleReducedMotion = useCallback(() => {
    setManualReducedMotion((prev) => {
      const current = prev === null ? systemReducedMotion : prev;
      return !current;
    });
  }, [systemReducedMotion]);

  // 舞台「上一期 / 下一期」基于当前页列表顺序（rows[0] 最新，rows[n-1] 更早）
  const currentData = isLoading || error ? null : data;
  const rows = currentData?.rows || [];
  const latest = currentData?.latest;
  const latestOutsideFilter = latest && (
    !latest.issue.startsWith(appliedFilters.issue) ||
    latest.date < appliedFilters.start ||
    (appliedFilters.end && latest.date > appliedFilters.end)
  );
  const focusedIndexInRows = useMemo(() => {
    if (!focusedDraw || rows.length === 0) return -1;
    return rows.findIndex((row) => row.issue === focusedDraw.issue);
  }, [focusedDraw, rows]);

  const canStepPrev =
    rows.length > 0 &&
    (focusedIndexInRows === -1 || focusedIndexInRows < rows.length - 1);
  const canStepNext = focusedIndexInRows > 0;

  const handleStepPrev = useCallback(() => {
    if (rows.length === 0) return;
    if (focusedIndexInRows === -1) {
      focusNewDraw(rows[0]);
      return;
    }
    if (focusedIndexInRows < rows.length - 1) {
      focusNewDraw(rows[focusedIndexInRows + 1]);
    }
  }, [rows, focusedIndexInRows, focusNewDraw]);

  const handleStepNext = useCallback(() => {
    if (focusedIndexInRows > 0) {
      focusNewDraw(rows[focusedIndexInRows - 1]);
    }
  }, [rows, focusedIndexInRows, focusNewDraw]);

  const handleReturnLatest = useCallback(() => {
    if (data?.latest) {
      focusNewDraw(data.latest);
    }
  }, [data, focusNewDraw]);

  const ballInsight = useMemo(
    () =>
      currentData && computeBallInsight({
        selectedBall,
        stats: currentData.stats,
        matched: currentData.matched,
        focusedDraw,
        rows,
        type
      }),
    [selectedBall, currentData, focusedDraw, rows, type]
  );

  const handleJumpMobileSection = useCallback((sectionKey) => {
    setMobileSection(sectionKey);
    const targetId = sectionKey === 'frequency' ? 'panel-frequency' : 'panel-history';
    const el = document.getElementById(targetId);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }, [reducedMotion]);

  const isRefetching = isLoading && Boolean(data);

  return (
    <div className={`app-shell theme--${type} ${reducedMotion ? 'is-reduced-motion' : ''}`}>
      <HeaderBar
        type={type}
        data={data}
        error={error}
        onChangeType={handleChangeType}
        onOpenNotice={() => setNoticeOpen(true)}
      />

      <main className="studio-main">
        <nav className="workspace-nav" aria-label="工作台功能">
          {WORKSPACE_TABS.map(tab => (
            <button key={tab.key} type="button" aria-pressed={activeTab === tab.key}
              onClick={() => openWorkspace(tab.key)}>
              {tab.shortLabel}
            </button>
          ))}
        </nav>

        <StageSection
          stageRef={stageSectionRef}
          type={type}
          focusedDraw={displayDraw}
          previewTicket={isPreviewMode ? previewTicket : null}
          onClosePreview={closePreview}
          latestDraw={data?.latest || null}
          overlapNumbers={isPreviewMode ? null : overlapNumbers}
          selectedBall={isPreviewMode ? previewBall : selectedBall}
          ballInsight={isPreviewMode ? null : ballInsight}
          renderMode={renderMode}
          renderFallbackReason={renderFallbackReason}
          webglSupported={webglSupported}
          reducedMotion={reducedMotion}
          canStepPrev={canStepPrev}
          canStepNext={canStepNext}
          isLoading={isLoading}
          error={error}
          noMatches={currentData?.matched === 0}
          latestOutsideFilter={latestOutsideFilter}
          onRetry={handleRetry}
          onSelectBall={handleStageBall}
          onClearSelection={handleClearSelection}
          onStepPrev={handleStepPrev}
          onStepNext={handleStepNext}
          onReturnLatest={handleReturnLatest}
          onFocusMatchedRow={focusNewDraw}
          onToggleRenderMode={handleToggleRenderMode}
          onToggleReducedMotion={handleToggleReducedMotion}
          onWebGLContextLost={handleWebGLContextLost}
        />

        {activeTab !== 'history' && (
          <section className="prediction-workspace" ref={workspaceRef} tabIndex={-1}
            aria-label={activeTab === 'pick' ? '智能选号' : '走势分析'}>
            {activeTab === 'pick' ? (
              <PickWorkspace key={type} preferences={preferences} onPreview={showPreview} onResetPreview={closePreview} />
            ) : (
              <AnalysisWorkspace key={type} preferences={preferences} />
            )}
          </section>
        )}
        {activeTab === 'history' && (
          <>
            <FilterToolbar
              draftFilters={draftFilters}
              appliedFilters={appliedFilters}
              latestDate={data?.latest?.date || ''}
              earliestDate={data?.earliest || ''}
              validationError={validationError}
              error={error}
              isLoading={isLoading}
              matchedCount={currentData?.matched}
              totalCount={data?.total}
              onDraftChange={handleDraftChange}
              onSubmit={handleSubmitFilters}
              onReset={handleResetFilters}
              onApplyPreset={handleApplyPreset}
            />

            {/* 移动端便捷锚点切换条 */}
            <div className="mobile-section-jump" role="navigation" aria-label="移动端视图快速定位">
              <button
                type="button"
                className={`mobile-jump-btn ${mobileSection === 'history' ? 'is-active' : ''}`}
                onClick={() => handleJumpMobileSection('history')}
              >
                历史开奖记录
              </button>
              <button
                type="button"
                className={`mobile-jump-btn ${mobileSection === 'frequency' ? 'is-active' : ''}`}
                onClick={() => handleJumpMobileSection('frequency')}
              >
                同区号码频次
              </button>
            </div>

            <div className="workspace-grid">
              <HistoryPanel
                type={type}
                data={currentData}
                focusedIssue={focusedDraw?.issue || ''}
                selectedBall={selectedBall}
                ballInsight={ballInsight}
                isInitialLoading={isLoading}
                isRefetching={isRefetching}
                error={error}
                onFocusDraw={focusNewDraw}
                onSelectBall={handleSelectBall}
                onClearSelection={handleClearSelection}
                onPageChange={setPage}
                onResetFilters={handleResetFilters}
                onRetry={handleRetry}
              />

              <FrequencyPanel
                type={type}
                data={currentData}
                focusedDraw={focusedDraw}
                selectedBall={selectedBall}
                sortBy={sortBy}
                isInitialLoading={isLoading}
                error={error}
                onChangeSortBy={setSortBy}
                onSelectBall={handleSelectBall}
              />
            </div>
          </>
        )}
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <span>开奖档案室 · 本地历史开奖数据归档查询</span>
          <span>历史数据无法预测未来，每次开奖均为独立随机事件，请理性对待</span>
        </div>
      </footer>

      {/* 选球时即在页脚后占位，跳到页尾时无需等待舞台观察器再调整文档高度。 */}
      {activeTab === 'history' && ballInsight && (
        <div
          className="mobile-floating-linkbar"
          style={{ visibility: isStageOutOfView ? 'visible' : 'hidden' }}
          data-testid="mobile-floating-linkbar"
          role="status"
          aria-live="polite"
        >
          <div className="mobile-floating-info">
            <span className={`link-dot link-dot--${type}-${ballInsight.ball.zone}`} aria-hidden="true" />
            <span>
              已联动 <strong>{ballInsight.label}</strong>
              {ballInsight.hasStats
                ? ` · 本页命中 ${ballInsight.matchedCountOnPage} 期`
                : ' · 当前筛选无匹配'}
            </span>
          </div>
          <button
            type="button"
            className="mobile-floating-clear"
            onClick={handleClearSelection}
          >
            取消联动 ×
          </button>
        </div>
      )}

      <DataNoticeModal
        open={noticeOpen}
        onClose={() => setNoticeOpen(false)}
        data={data}
        type={type}
      />
    </div>
  );
}
