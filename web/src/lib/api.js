import { buildHistoryUrl, getLotteryMeta } from './lottery.js';

function validBalls(balls, zone) {
  if (!Array.isArray(balls) || balls.length !== zone.count) return false;
  if (new Set(balls).size !== zone.count) return false;
  return balls.every(ball =>
    typeof ball === 'string' && /^\d{2}$/.test(ball) && Number(ball) >= 1 && Number(ball) <= zone.max
  );
}

function validStats(stats, zone) {
  if (stats?.label !== zone.label || stats.count !== zone.count) return false;
  const counts = stats.frequencies;
  return Array.isArray(counts) && counts.length === zone.max &&
    counts.every(count => Number.isSafeInteger(count) && count >= 0);
}

// 历史接口可能不带彩种字段，空筛选也要验证独立返回的最新期和两区统计。
function matchesLottery(payload, type) {
  const meta = getLotteryMeta(type);
  const issuePattern = type === 'ssq' ? /^\d{7}$/ : /^\d{5}$/;
  const matchesType = item => item && (item.type == null || item.type === type) &&
    (item.lotteryType == null || item.lotteryType === type);
  const validDraw = draw => (
    matchesType(draw) &&
    typeof draw.issue === 'string' && issuePattern.test(draw.issue) &&
    validBalls(draw.front, meta.front) && validBalls(draw.back, meta.back)
  );
  if (!matchesType(payload) || !Array.isArray(payload.rows)) return false;
  const emptyArchive = payload.total === 0 && payload.rows.length === 0 && payload.latest == null;
  if (!emptyArchive && !validDraw(payload.latest)) return false;
  return payload.rows.every(validDraw) &&
    validStats(payload.stats?.front, meta.front) &&
    validStats(payload.stats?.back, meta.back);
}

export class HistoryApiError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN' } = {}) {
    super(message);
    this.name = 'HistoryApiError';
    this.status = status;
    this.code = code;
  }
}

export async function fetchHistoryData({
  type,
  filters,
  page = 1,
  signal,
  timeoutMs = 8500
}) {
  const url = buildHistoryUrl(type, filters, page);
  const controller = new AbortController();
  let timedOut = false;

  const onParentAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      throw new DOMException('请求已取消', 'AbortError');
    }
    signal.addEventListener('abort', onParentAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });

    if (!response.ok) {
      let detail = '';
      try {
        const text = await response.text();
        if (text) {
          const parsed = JSON.parse(text);
          if (parsed && typeof parsed.error === 'string') {
            detail = parsed.error;
          }
        }
      } catch {
        // 忽略非 JSON 错误体
      }

      if (response.status === 400) {
        throw new HistoryApiError(detail || '查询参数无效，请核对期号或日期范围后重试', {
          status: 400,
          code: 'BAD_REQUEST'
        });
      }
      if (response.status === 504) {
        throw new HistoryApiError(detail || '上游历史数据服务响应超时，请稍后点击重试', {
          status: 504,
          code: 'GATEWAY_TIMEOUT'
        });
      }
      if (response.status >= 500) {
        throw new HistoryApiError(
          detail || `历史数据服务暂时异常（HTTP ${response.status}），请点击重试`,
          {
            status: response.status,
            code: 'SERVER_ERROR'
          }
        );
      }
      throw new HistoryApiError(detail || `请求失败（HTTP ${response.status}），请稍后重试`, {
        status: response.status,
        code: 'HTTP_ERROR'
      });
    }

    const payload = await response.json();
    if (!matchesLottery(payload, type)) {
      throw new HistoryApiError(`返回的历史数据与${getLotteryMeta(type).name}开奖格式不符，请重试`, {
        status: response.status,
        code: 'INVALID_PAYLOAD'
      });
    }
    return payload;
  } catch (err) {
    if (err instanceof HistoryApiError) {
      throw err;
    }
    if (err && err.name === 'AbortError') {
      if (timedOut) {
        throw new HistoryApiError('请求历史数据超时，请检查本地服务状态后重试', {
          status: 0,
          code: 'TIMEOUT'
        });
      }
      throw err;
    }
    throw new HistoryApiError('网络连接中断或本地接口暂不可达，请稍后点击重试', {
      status: 0,
      code: 'NETWORK_ERROR'
    });
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onParentAbort);
    }
  }
}
