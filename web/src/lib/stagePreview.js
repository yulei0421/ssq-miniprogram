import {
  buildTicketKey,
  calcTicketMetrics,
  formatTicketCopyText,
  getLotteryMeta as getPredictionLotteryMeta,
  normalizeBallList
} from '../../prediction/index.mjs';

export const WORKSPACE_TABS = Object.freeze([
  {
    key: 'history',
    label: '历史查询与频次',
    shortLabel: '历史与频次',
    desc: '历史档案筛选与同区频次双向联动'
  },
  {
    key: 'pick',
    label: '智能选号',
    shortLabel: '智能选号',
    desc: '历史排重随机、统计模型与 3D 模拟预览'
  },
  {
    key: 'analysis',
    label: '走势分析',
    shortLabel: '走势分析',
    desc: '近期双轴走势、后区遗漏与马尔可夫转移'
  }
]);

export const PREVIEW_DISCLAIMER_TEXT =
  '当前展示为算法模拟组合，仅供统计参考，非真实开奖结果，不会写入开奖档案';

/**
 * 构造独立于历史开奖档案的前端模拟预览组合对象。
 * 严格校验目标彩种号码数量与范围，非法输入返回 null。
 */
export function createPreviewTicket({
  ticket,
  type = 'ssq',
  sourceKey = 'balanced',
  sourceLabel = '统计模型推荐'
}) {
  if (!ticket || ticket.lotteryType !== type || (ticket.strategy && ticket.strategy !== sourceKey)) return null;
  const meta = getPredictionLotteryMeta(type);
  const front = normalizeBallList(ticket.front, meta.frontMax);
  const back = normalizeBallList(ticket.back, meta.backMax);

  if (front.length !== meta.frontCount || back.length !== meta.backCount) {
    return null;
  }

  const key = buildTicketKey(front, back);
  const metrics = ticket.metrics || calcTicketMetrics(front, meta.key);
  const copyText = ticket.copyText || formatTicketCopyText(front, back, meta.key);

  return {
    key,
    lotteryType: meta.key,
    front,
    back,
    sourceKey,
    sourceLabel,
    metrics,
    copyText,
    isPreview: true
  };
}

/**
 * 解析舞台当前展示状态：严格按彩种隔离，防止跨彩种模拟态残留。
 */
export function resolveStageState({ previewTicket, focusedDraw, type }) {
  const isPreviewMode = Boolean(
    previewTicket && previewTicket.lotteryType === type
  );
  if (isPreviewMode) {
    return {
      isPreviewMode: true,
      displayDraw: {
        issue: `preview-${previewTicket.key}`,
        date: '',
        front: previewTicket.front,
        back: previewTicket.back,
        isPreview: true
      }
    };
  }
  return {
    isPreviewMode: false,
    displayDraw: focusedDraw || null
  };
}

/**
 * 公共平滑滚动工具（尊重 reducedMotion 偏好）
 */
export function scrollElementIntoView(element, reducedMotion = false) {
  if (!element || typeof element.scrollIntoView !== 'function') return;
  element.scrollIntoView({
    behavior: reducedMotion ? 'auto' : 'smooth',
    block: 'start'
  });
}
