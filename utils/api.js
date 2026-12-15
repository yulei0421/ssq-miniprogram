const builtinCompactHistory = require('../data/ssq-history');
const { padBall, cleanDate, formatDateTime } = require('./common');

const STORAGE_KEY_HISTORY = 'ssq_history_cache_v1';
const STORAGE_KEY_SYNC_TIME = 'ssq_last_sync_time_v1';

/**
 * 双色球接口配置（与 yulei0421/lotto-spider 中 spider.js 保持一致）
 * 说明：
 * 1. 开发调试阶段可在微信开发者工具中勾选「不校验合法域名」，直连官网接口或本地代理；
 * 2. 正式上线发布小程序时，建议将 API_URL 改为自己部署的 HTTPS 代理地址（参考 server/proxy.js）。
 */
const API_CONFIG = {
  API_URL: 'https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice',
  DEFAULT_PARAMS: {
    name: 'ssq',
    issueCount: '',
    issueStart: '',
    issueEnd: '',
    dayStart: '',
    dayEnd: '',
    pageNo: 1,
    pageSize: 100,
    week: '',
    systemType: 'PC'
  },
  HEADERS: {
    Accept: 'application/json, text/javascript, */*; q=0.01',
    Referer: 'https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/',
    'X-Requested-With': 'XMLHttpRequest'
  },
  TIMEOUT: 10000
};

/**
 * 解码内置紧凑数组为标准开奖对象
 * @param {Array} compactRows
 * @returns {Array}
 */
function decodeCompactHistory(compactRows) {
  return compactRows.map((row) => ({
    issue: String(row[0]),
    date: cleanDate(row[1]),
    front: String(row[2]).split(',').map(padBall),
    back: padBall(row[3])
  }));
}

/**
 * 格式化福彩官网接口返回的单条开奖数据
 * @param {Object} item
 * @returns {Object}
 */
function formatOfficialItem(item) {
  const redBalls = String(item.red || '')
    .split(',')
    .filter(Boolean)
    .map(padBall)
    .sort((a, b) => Number(a) - Number(b));

  return {
    issue: String(item.code || ''),
    date: cleanDate(item.date),
    front: redBalls,
    back: padBall(item.blue || '01'),
    poolMoney: item.poolmoney || ''
  };
}

/**
 * 合并并按期号去重降序排列（最新期在前）
 * @param {Array} baseList
 * @param {Array} incomingList
 * @returns {Array}
 */
function mergeAndSortHistory(baseList, incomingList) {
  const map = new Map();
  for (let i = 0; i < baseList.length; i++) {
    const item = baseList[i];
    if (item && item.issue) map.set(item.issue, item);
  }
  for (let i = 0; i < incomingList.length; i++) {
    const item = incomingList[i];
    if (item && item.issue && item.front && item.front.length === 6) {
      map.set(item.issue, item);
    }
  }
  return Array.from(map.values()).sort((a, b) => String(b.issue).localeCompare(String(a.issue)));
}

/**
 * 加载初始历史数据（优先读取本地缓存，回退到内置全量历史数据）
 */
function loadInitialHistory() {
  const builtinList = decodeCompactHistory(builtinCompactHistory);
  try {
    const cached = wx.getStorageSync(STORAGE_KEY_HISTORY);
    const syncTime = wx.getStorageSync(STORAGE_KEY_SYNC_TIME) || '';
    if (Array.isArray(cached) && cached.length >= builtinList.length) {
      return {
        list: mergeAndSortHistory(builtinList, cached),
        lastSyncTime: syncTime,
        source: syncTime ? '本地缓存（已同步）' : '内置历史数据'
      };
    }
  } catch (err) {
    console.warn('读取本地缓存失败，使用内置数据', err);
  }
  return {
    list: builtinList,
    lastSyncTime: '',
    source: '内置历史数据'
  };
}

/**
 * 请求双色球官网接口单页数据
 * @param {number} pageNo
 * @param {number} pageSize
 * @returns {Promise<{list: Array, total: number}>}
 */
function fetchOfficialPage(pageNo = 1, pageSize = API_CONFIG.DEFAULT_PARAMS.pageSize) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: API_CONFIG.API_URL,
      method: 'GET',
      data: {
        ...API_CONFIG.DEFAULT_PARAMS,
        pageNo,
        pageSize
      },
      header: API_CONFIG.HEADERS,
      timeout: API_CONFIG.TIMEOUT,
      success(res) {
        const body = res.data || {};
        if (res.statusCode === 200 && body.state === 0 && Array.isArray(body.result)) {
          resolve({
            list: body.result.map(formatOfficialItem),
            total: Number(body.total) || body.result.length
          });
        } else {
          reject(new Error(body.message || `接口返回异常(${res.statusCode})`));
        }
      },
      fail(err) {
        reject(new Error(err.errMsg || '网络请求失败'));
      }
    });
  });
}

/**
 * 同步最新双色球开奖数据并与现有历史合并缓存
 * @param {Array} currentList
 * @returns {Promise<{list: Array, addedCount: number, synced: boolean, message: string, lastSyncTime: string, source: string}>}
 */
async function syncLatestFromApi(currentList = []) {
  const baseList = currentList.length ? currentList : loadInitialHistory().list;
  try {
    const { list: latestPage } = await fetchOfficialPage(1, 100);
    const merged = mergeAndSortHistory(baseList, latestPage);
    const addedCount = Math.max(0, merged.length - baseList.length);
    const nowText = formatDateTime(new Date());

    try {
      wx.setStorageSync(STORAGE_KEY_HISTORY, merged);
      wx.setStorageSync(STORAGE_KEY_SYNC_TIME, nowText);
    } catch (storageErr) {
      console.warn('写入本地缓存失败', storageErr);
    }

    return {
      list: merged,
      addedCount,
      synced: true,
      message: addedCount > 0 ? `同步成功，新增 ${addedCount} 期开奖` : '已是最新开奖数据',
      lastSyncTime: nowText,
      source: '福彩接口实时同步'
    };
  } catch (err) {
    return {
      list: baseList,
      addedCount: 0,
      synced: false,
      message: '直连官网受限，已展示内置历史数据',
      lastSyncTime: wx.getStorageSync(STORAGE_KEY_SYNC_TIME) || '',
      source: '内置历史数据'
    };
  }
}

module.exports = {
  API_CONFIG,
  loadInitialHistory,
  fetchOfficialPage,
  syncLatestFromApi,
  mergeAndSortHistory
};
