/**
 * 本地持久化与选号篮管理纯逻辑层
 * 负责偏好设置（彩种、当前视图、预测策略、走势模式）与本地选号篮的读写与安全降级。
 */

import {
  buildTicketKey,
  calcTicketMetrics,
  formatSourceLabel,
  getLotteryMeta,
  normalizeBallList,
  normalizeLotteryType,
  normalizeStrategyKey,
  normalizeTabKey,
  normalizeTrendMode
} from './constants.mjs';

export const STORAGE_KEYS = Object.freeze({
  preferences: 'lottery_web_v1:preferences',
  ticketsPrefix: 'lottery_web_v1:saved_tickets:'
});

export const MAX_SAVED_TICKETS = 30;

export const DEFAULT_PREFERENCES = Object.freeze({
  activeLottery: 'ssq',
  activeTab: 'history',
  activeStrategy: 'balanced',
  chartMode: 'all'
});

function getDefaultBackend() {
  try {
    return typeof globalThis !== 'undefined' && globalThis.localStorage
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

/**
 * 创建带容错保护的 JSON 存储适配器（支持传入内存 Mock 以便测试或 SSR 复用）。
 */
export function createStorageAdapter(backend = getDefaultBackend()) {
  return {
    read(key, fallback) {
      if (!backend || typeof backend.getItem !== 'function') return fallback;
      try {
        const raw = backend.getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    write(key, value) {
      if (!backend || typeof backend.setItem !== 'function') return false;
      try {
        backend.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      if (!backend || typeof backend.removeItem !== 'function') return false;
      try {
        backend.removeItem(key);
        return true;
      } catch {
        return false;
      }
    }
  };
}

export function loadPreferences(storage = createStorageAdapter()) {
  const stored = storage.read(STORAGE_KEYS.preferences, null);
  if (!stored || typeof stored !== 'object') {
    return { ...DEFAULT_PREFERENCES };
  }
  return {
    activeLottery: normalizeLotteryType(stored.activeLottery),
    activeTab: normalizeTabKey(stored.activeTab),
    activeStrategy: normalizeStrategyKey(stored.activeStrategy),
    chartMode: normalizeTrendMode(stored.chartMode)
  };
}

export function savePreferences(patch, storage = createStorageAdapter()) {
  const current = loadPreferences(storage);
  const next = {
    activeLottery: patch.activeLottery !== undefined
      ? normalizeLotteryType(patch.activeLottery)
      : current.activeLottery,
    activeTab: patch.activeTab !== undefined
      ? normalizeTabKey(patch.activeTab)
      : current.activeTab,
    activeStrategy: patch.activeStrategy !== undefined
      ? normalizeStrategyKey(patch.activeStrategy)
      : current.activeStrategy,
    chartMode: patch.chartMode !== undefined
      ? normalizeTrendMode(patch.chartMode)
      : current.chartMode
  };
  storage.write(STORAGE_KEYS.preferences, next);
  return next;
}

function getTicketStorageKey(type) {
  return `${STORAGE_KEYS.ticketsPrefix}${normalizeLotteryType(type)}`;
}

function sanitizeSavedTicket(item, type) {
  if (!item || typeof item !== 'object' || (item.lotteryType && item.lotteryType !== type)) return null;
  const meta = getLotteryMeta(type);
  const front = normalizeBallList(item.front, meta.frontMax);
  const back = normalizeBallList(item.back, meta.backMax);
  if (front.length !== meta.frontCount || back.length !== meta.backCount) {
    return null;
  }
  const key = buildTicketKey(front, back);
  const source = typeof item.source === 'string' && item.source ? item.source : 'balanced';
  return {
    id: typeof item.id === 'string' && item.id ? item.id : key,
    key,
    lotteryType: meta.key,
    front,
    back,
    source,
    sourceLabel: formatSourceLabel(source),
    metrics: calcTicketMetrics(front, meta.key),
    savedAt: typeof item.savedAt === 'string' && item.savedAt ? item.savedAt : new Date().toISOString()
  };
}

export function loadSavedTickets(type, storage = createStorageAdapter()) {
  const safeType = normalizeLotteryType(type);
  const raw = storage.read(getTicketStorageKey(safeType), []);
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const list = [];
  for (const item of raw) {
    const clean = sanitizeSavedTicket(item, safeType);
    if (clean && !seen.has(clean.key)) {
      seen.add(clean.key);
      list.push(clean);
    }
  }
  return list.slice(0, MAX_SAVED_TICKETS);
}

/**
 * 将单注号码加入本地选号篮（按号码组合自动去重，已存在则置顶并更新来源标记）。
 */
export function addSavedTicket(type, ticket, storage = createStorageAdapter()) {
  const safeType = normalizeLotteryType(type);
  const clean = sanitizeSavedTicket(ticket, safeType);
  const current = loadSavedTickets(safeType, storage);
  if (!clean) {
    return { list: current, added: false, duplicated: false, item: null };
  }
  const existed = current.some(item => item.key === clean.key);
  const next = [clean, ...current.filter(item => item.key !== clean.key)].slice(0, MAX_SAVED_TICKETS);
  if (storage.write(getTicketStorageKey(safeType), next) === false) {
    return { list: current, added: false, duplicated: false, item: null };
  }
  return { list: next, added: !existed, duplicated: existed, item: clean };
}

export function removeSavedTicket(type, idOrKey, storage = createStorageAdapter()) {
  const safeType = normalizeLotteryType(type);
  const current = loadSavedTickets(safeType, storage);
  const next = current.filter(item => item.id !== idOrKey && item.key !== idOrKey);
  return storage.write(getTicketStorageKey(safeType), next) === false ? current : next;
}

export function clearSavedTickets(type, storage = createStorageAdapter()) {
  const safeType = normalizeLotteryType(type);
  if (storage.remove(getTicketStorageKey(safeType)) === false) return loadSavedTickets(safeType, storage);
  return [];
}

/**
 * 复制文本到系统剪贴板（兼容现代浏览器 Clipboard API 与降级方案）。
 */
export async function copyTextToClipboard(text) {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 降级到临时文本域复制
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return Boolean(ok);
  } catch {
    return false;
  }
}
