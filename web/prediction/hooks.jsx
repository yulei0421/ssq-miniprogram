/**
 * 预测、分析与选号自定义 React Hooks
 * 与 UI 解耦，可供桌面端、移动端及 3D 新版等任意前端视图直接复用。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchPrediction } from './adapter.mjs';
import {
  buildTicketKey,
  normalizeLotteryType,
  normalizeStrategyKey,
  normalizeTabKey,
  normalizeTrendMode
} from './constants.mjs';
import {
  addSavedTicket,
  clearSavedTickets,
  copyTextToClipboard,
  createStorageAdapter,
  loadPreferences,
  loadSavedTickets,
  removeSavedTicket,
  savePreferences
} from './storage.mjs';

function readTabFromHash() {
  if (typeof window === 'undefined') return null;
  const raw = window.location.hash.replace(/^#/, '').trim();
  if (raw === 'pick' || raw === 'analysis' || raw === 'history') {
    return raw;
  }
  return null;
}

/**
 * 持久化全局偏好（当前彩种、功能标签页、预测策略、走势图显示模式）。
 */
export function useLotteryPreferences(options = {}) {
  const storage = useMemo(() => createStorageAdapter(options.storageBackend), [options.storageBackend]);

  const [prefs, setPrefs] = useState(() => {
    const saved = loadPreferences(storage);
    const hashTab = readTabFromHash();
    return {
      ...saved,
      ...(hashTab ? { activeTab: hashTab } : null)
    };
  });

  const updatePrefs = useCallback((patch) => {
    setPrefs((prev) => {
      const next = savePreferences({ ...prev, ...patch }, storage);
      return next;
    });
  }, [storage]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onHashChange = () => {
      const hashTab = readTabFromHash();
      if (hashTab) {
        updatePrefs({ activeTab: hashTab });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [updatePrefs]);

  const setActiveLottery = useCallback((type) => {
    updatePrefs({ activeLottery: normalizeLotteryType(type) });
  }, [updatePrefs]);

  const setActiveTab = useCallback((tab) => {
    const nextTab = normalizeTabKey(tab);
    updatePrefs({ activeTab: nextTab });
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const nextHash = `#${nextTab}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
    }
  }, [updatePrefs]);

  const setActiveStrategy = useCallback((strategy) => {
    updatePrefs({ activeStrategy: normalizeStrategyKey(strategy) });
  }, [updatePrefs]);

  const setChartMode = useCallback((mode) => {
    updatePrefs({ chartMode: normalizeTrendMode(mode) });
  }, [updatePrefs]);

  return {
    ...prefs,
    setActiveLottery,
    setActiveTab,
    setActiveStrategy,
    setChartMode
  };
}

/**
 * 每个模块独立请求。渲染时按请求身份取值，切换参数或重试的首帧即隐藏旧结果。
 */
export function usePredictionData(type, activeStrategy = 'balanced', options = {}) {
  const safeType = normalizeLotteryType(type);
  const { mode = 'all', trendCount = 20, fetchImpl, timeoutMs } = options;
  const strategy = mode === 'random' || mode === 'analysis'
    ? 'balanced' : normalizeStrategyKey(activeStrategy);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const requestKey = [safeType, mode, strategy, trendCount, revision].join(':');
  const reload = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    fetchPrediction(safeType, {
      mode,
      strategy,
      includeStrategy: mode === 'predict' || strategy !== 'balanced',
      trendCount: mode === 'analysis' ? trendCount : null,
      signal: controller.signal,
      fetchImpl,
      timeoutMs
    }).then(data => {
      if (controller.signal.aborted) return;
      setResult({ requestKey, status: 'success', data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ requestKey, status: 'error', error });
    });
    return () => controller.abort();
  }, [requestKey, safeType, mode, strategy, trendCount, fetchImpl, timeoutMs]);

  const current = result?.requestKey === requestKey ? result : null;
  const data = current?.data ?? null;
  return {
    status: current?.status ?? 'loading',
    error: current?.error ?? null,
    data,
    randomTicket: data?.randomTicket ?? null,
    currentPrediction: data?.predictions[strategy] ?? null,
    backAnalysis: data?.backAnalysis ?? null,
    markov: data?.markov ?? null,
    frontAnalysis: data?.frontAnalysis ?? { hotList: [], coldList: [] },
    recentDraws: data?.recentDraws ?? [],
    reload
  };
}

/**
 * 本地选号篮（收藏记录）Hook，按彩种独立持久化在 localStorage 中。
 */
export function useSavedTickets(type, options = {}) {
  const safeType = normalizeLotteryType(type);
  const storage = useMemo(() => createStorageAdapter(options.storageBackend), [options.storageBackend]);
  // 彩种变化的首帧即使用对应的篮子，避免在 effect 更新之前展示上一彩种。
  const scope = useMemo(() => ({ type: safeType, storage }), [safeType, storage]);
  const [saved, setSaved] = useState(() => ({ scope, tickets: loadSavedTickets(safeType, storage) }));
  const tickets = saved.scope === scope ? saved.tickets : loadSavedTickets(safeType, storage);

  useEffect(() => {
    setSaved({ scope, tickets: loadSavedTickets(scope.type, scope.storage) });
  }, [scope]);

  const savedKeySet = useMemo(() => new Set(tickets.map(item => item.key)), [tickets]);

  const saveTicket = useCallback((ticket, source = 'balanced') => {
    if (!ticket || ticket.lotteryType !== safeType || source !== (ticket.strategy ?? 'random')) {
      return { added: false, duplicated: false, item: null };
    }
    const result = addSavedTicket(safeType, {
      front: ticket.front,
      back: ticket.back,
      source
    }, storage);
    setSaved({ scope, tickets: result.list });
    return result;
  }, [safeType, storage, scope]);

  const removeTicket = useCallback((idOrKey) => {
    setSaved({ scope, tickets: removeSavedTicket(safeType, idOrKey, storage) });
  }, [safeType, storage, scope]);

  const clearAll = useCallback(() => {
    setSaved({ scope, tickets: clearSavedTickets(safeType, storage) });
  }, [safeType, storage, scope]);

  const isSaved = useCallback((front, back) => {
    if (!front?.length || !back?.length) return false;
    return savedKeySet.has(buildTicketKey(front, back));
  }, [savedKeySet]);

  return {
    tickets,
    saveTicket,
    removeTicket,
    clearAll,
    isSaved
  };
}

/**
 * 剪贴板复制与轻提示反馈 Hook（统一抽离，避免重复状态管理）。
 */
export function useCopyFeedback(durationMs = 2000) {
  const [feedback, setFeedback] = useState('');
  const timerRef = useRef(null);

  const showFeedback = useCallback((message) => {
    setFeedback(message);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setFeedback('');
    }, durationMs);
  }, [durationMs]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const copy = useCallback(async (text, successText = '已复制到剪贴板') => {
    const ok = await copyTextToClipboard(text);
    showFeedback(ok ? successText : '复制失败，请手动选中复制');
    return ok;
  }, [showFeedback]);

  return { feedback, copy, showFeedback };
}
