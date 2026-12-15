const builtinSsqHistory = require('../data/ssq-history');
const builtinDltHistory = require('../data/dlt-history');
const { padBall, normalizeBackList, cleanDate, formatDateTime, getLotteryConfig } = require('./common');

/**
 * 双彩种官方接口配置
 * - ssq: 中国福利彩票官网双色球接口
 * - dlt: 中国体育彩票官网超级大乐透接口 (gameNo=85)
 */
const API_CONFIG = {
  ssq: {
    url: 'https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice',
    storageKey: 'ssq_history_cache_v2',
    syncTimeKey: 'ssq_last_sync_time_v2',
    builtin: builtinSsqHistory,
    headers: {
      Accept: 'application/json, text/javascript, */*; q=0.01',
      Referer: 'https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/',
      'X-Requested-With': 'XMLHttpRequest'
    },
    buildParams(pageNo, pageSize) {
      return {
        name: 'ssq',
        issueCount: '',
        issueStart: '',
        issueEnd: '',
        dayStart: '',
        dayEnd: '',
        pageNo,
        pageSize,
        week: '',
        systemType: 'PC'
      };
    },
    parseResponse(body) {
      if (body.state !== 0 || !Array.isArray(body.result)) {
        throw new Error(body.message || '双色球接口返回异常');
      }
      return {
        total: Number(body.total) || body.result.length,
        list: body.result.map((item) => ({
          issue: String(item.code || ''),
          date: cleanDate(item.date),
          front: String(item.red || '')
            .split(',')
            .filter(Boolean)
            .map(padBall)
            .sort((a, b) => Number(a) - Number(b)),
          back: normalizeBackList(item.blue || '01')
        }))
      };
    }
  },
  dlt: {
    url: 'https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry',
    storageKey: 'dlt_history_cache_v1',
    syncTimeKey: 'dlt_last_sync_time_v1',
    builtin: builtinDltHistory,
    headers: {
      Accept: 'application/json, text/plain, */*',
      Referer: 'https://www.lottery.gov.cn/'
    },
    buildParams(pageNo, pageSize) {
      return {
        gameNo: 85,
        provinceId: 0,
        pageSize,
        isVerify: 1,
        pageNo
      };
    },
    parseResponse(body) {
      if (!body.success || body.errorCode !== '0' || !Array.isArray(body.value && body.value.list)) {
        throw new Error(body.errorMessage || '大乐透接口返回异常');
      }
      const list = body.value.list
        .map((item) => {
          const parts = String(item.lotteryDrawResult || '')
            .trim()
            .split(/\s+/)
            .filter(Boolean);
          if (parts.length < 7) return null;
          return {
            issue: String(item.lotteryDrawNum || ''),
            date: cleanDate(item.lotteryDrawTime),
            front: parts
              .slice(0, 5)
              .map(padBall)
              .sort((a, b) => Number(a) - Number(b)),
            back: normalizeBackList(parts.slice(5, 7))
          };
        })
        .filter(Boolean);

      return {
        total: Number(body.value.total) || list.length,
        list
      };
    }
  }
};

function getApiSpec(lotteryType = 'ssq') {
  return API_CONFIG[lotteryType] || API_CONFIG.ssq;
}

/**
 * 解码内置紧凑数组为标准开奖对象（统一 back 为数组）
 */
function decodeCompactHistory(compactRows) {
  return compactRows.map((row) => ({
    issue: String(row[0]),
    date: cleanDate(row[1]),
    front: String(row[2]).split(',').map(padBall),
    back: normalizeBackList(row[3])
  }));
}

/**
 * 合并并按期号去重降序排列（最新期在前）
 */
function mergeAndSortHistory(baseList, incomingList, lotteryType = 'ssq') {
  const cfg = getLotteryConfig(lotteryType);
  const map = new Map();
  const putItem = (item) => {
    if (!item || !item.issue) return;
    const front = Array.isArray(item.front) ? item.front.map(padBall) : [];
    const back = normalizeBackList(item.back);
    if (front.length === cfg.frontCount && back.length === cfg.backCount) {
      map.set(String(item.issue), {
        issue: String(item.issue),
        date: cleanDate(item.date),
        front,
        back
      });
    }
  };

  baseList.forEach(putItem);
  incomingList.forEach(putItem);
  return Array.from(map.values()).sort((a, b) => String(b.issue).localeCompare(String(a.issue)));
}

/**
 * 加载指定彩种的初始历史数据（优先本地缓存，回退内置历史数据）
 */
function loadInitialHistory(lotteryType = 'ssq') {
  const spec = getApiSpec(lotteryType);
  const builtinList = decodeCompactHistory(spec.builtin);
  try {
    const cached = wx.getStorageSync(spec.storageKey);
    const syncTime = wx.getStorageSync(spec.syncTimeKey) || '';
    if (Array.isArray(cached) && cached.length >= builtinList.length) {
      return {
        list: mergeAndSortHistory(builtinList, cached, lotteryType),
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
 * 请求指定彩种官网接口单页数据
 */
function fetchOfficialPage(lotteryType = 'ssq', pageNo = 1, pageSize = 100) {
  const spec = getApiSpec(lotteryType);
  return new Promise((resolve, reject) => {
    wx.request({
      url: spec.url,
      method: 'GET',
      data: spec.buildParams(pageNo, pageSize),
      header: spec.headers,
      timeout: 10000,
      success(res) {
        try {
          if (res.statusCode !== 200) {
            throw new Error(`接口 HTTP 异常(${res.statusCode})`);
          }
          resolve(spec.parseResponse(res.data || {}));
        } catch (parseErr) {
          reject(parseErr);
        }
      },
      fail(err) {
        reject(new Error(err.errMsg || '网络请求失败'));
      }
    });
  });
}

/**
 * 通过微信云函数 fetchLottery 拉取指定彩种官方最新开奖数据
 * 优点：云端 Node.js 发起请求，彻底绕开小程序 Referer 限制与合法域名限制，真机与上线直接可用
 */
function fetchViaCloudFunction(lotteryType = 'ssq', pageNo = 1, pageSize = 100) {
  return new Promise((resolve, reject) => {
    if (!wx.cloud || !wx.cloud.callFunction) {
      return reject(new Error('当前环境未开启微信云开发'));
    }
    wx.cloud.callFunction({
      name: 'fetchLottery',
      data: {
        lotteryType,
        pageNo,
        pageSize
      },
      success(res) {
        const result = res.result || {};
        if (result.success && Array.isArray(result.list)) {
          resolve({
            total: Number(result.total) || result.list.length,
            list: result.list
          });
        } else {
          reject(new Error(result.message || '云函数返回数据异常'));
        }
      },
      fail(err) {
        reject(new Error(err.errMsg || '云函数调用失败，请确认已上传部署 fetchLottery'));
      }
    });
  });
}

/**
 * 同步指定彩种最新开奖数据并与现有历史合并缓存
 * 优先调用微信云函数 fetchLottery；若尚未部署云函数则安全回退内置历史数据
 */
async function syncLatestFromApi(lotteryType = 'ssq', currentList = []) {
  const spec = getApiSpec(lotteryType);
  const baseList = currentList.length ? currentList : loadInitialHistory(lotteryType).list;
  try {
    const { list: latestPage } = await fetchViaCloudFunction(lotteryType, 1, 100);
    const merged = mergeAndSortHistory(baseList, latestPage, lotteryType);
    const addedCount = Math.max(0, merged.length - baseList.length);
    const nowText = formatDateTime(new Date());

    try {
      wx.setStorageSync(spec.storageKey, merged);
      wx.setStorageSync(spec.syncTimeKey, nowText);
    } catch (storageErr) {
      console.warn('写入本地缓存失败', storageErr);
    }

    return {
      lotteryType,
      list: merged,
      addedCount,
      synced: true,
      message: addedCount > 0 ? `同步成功，新增 ${addedCount} 期开奖` : '已是最新开奖数据',
      lastSyncTime: nowText,
      source: '微信云函数实时同步'
    };
  } catch (err) {
    const rawMsg = (err && err.message) || '';
    console.error(`[${lotteryType}] 云函数同步失败详情:`, err);
    let tip = '云函数同步失败，请查看控制台';
    if (rawMsg.includes('未开启微信云开发')) {
      tip = '请先在开发者工具开通云开发';
    } else if (rawMsg.includes('env') || rawMsg.includes('INVALID_ENV')) {
      tip = '请在 app.js 填入云环境 ID';
    } else if (rawMsg.includes('FunctionName') || rawMsg.includes('not found') || rawMsg.includes('-501000')) {
      tip = '请右键上传部署 fetchLottery';
    } else if (rawMsg.includes('timeout') || rawMsg.includes('超时')) {
      tip = '官方接口超时，请稍后重试';
    }
    return {
      lotteryType,
      list: baseList,
      addedCount: 0,
      synced: false,
      message: tip,
      lastSyncTime: wx.getStorageSync(spec.syncTimeKey) || '',
      source: '内置历史数据'
    };
  }
}

module.exports = {
  API_CONFIG,
  loadInitialHistory,
  fetchViaCloudFunction,
  fetchOfficialPage,
  syncLatestFromApi,
  mergeAndSortHistory
};
