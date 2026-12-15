const { loadInitialHistory, syncLatestFromApi } = require('./utils/api');

// 若你有多个微信云开发环境，可在此填入指定环境 ID；留空则自动使用当前默认云环境
const CLOUD_ENV_ID = 'cloud1-d4g17pnq8e95201d6';

App({
  globalData: {
    activeLottery: 'ssq', // 当前选中彩种：'ssq'（双色球） | 'dlt'（超级大乐透）
    cloudReady: false,
    lotteries: {
      ssq: { historyList: [], lastSyncTime: '', dataSource: '内置历史数据' },
      dlt: { historyList: [], lastSyncTime: '', dataSource: '内置历史数据' }
    }
  },

  listeners: [],

  onLaunch() {
    // 初始化微信云开发
    if (wx.cloud) {
      const initOptions = { traceUser: true };
      if (CLOUD_ENV_ID) initOptions.env = CLOUD_ENV_ID;
      wx.cloud.init(initOptions);
      this.globalData.cloudReady = true;
    }

    ['ssq', 'dlt'].forEach((type) => {
      const initial = loadInitialHistory(type);
      this.globalData.lotteries[type] = {
        historyList: initial.list,
        lastSyncTime: initial.lastSyncTime,
        dataSource: initial.source
      };
    });

    // 启动时通过微信云函数自动静默同步双色球与大乐透最新开奖
    this.refreshDrawData('ssq');
    this.refreshDrawData('dlt');
  },

  /**
   * 获取当前激活彩种的数据包
   */
  getCurrentLotteryState(type) {
    const key = type || this.globalData.activeLottery || 'ssq';
    return this.globalData.lotteries[key] || this.globalData.lotteries.ssq;
  },

  /**
   * 切换全局彩种（仅更新状态，由当前页直接响应、其他 Tab 页在 onShow 时按需刷新，避免后台同时计算掉帧）
   */
  setActiveLottery(type) {
    if (type !== 'ssq' && type !== 'dlt') return;
    if (this.globalData.activeLottery === type) return;
    this.globalData.activeLottery = type;
  },

  subscribeDataUpdate(fn) {
    if (typeof fn === 'function' && !this.listeners.includes(fn)) {
      this.listeners.push(fn);
    }
  },

  unsubscribeDataUpdate(fn) {
    this.listeners = this.listeners.filter((item) => item !== fn);
  },

  notifyListeners(payload) {
    this.listeners.forEach((fn) => {
      try {
        fn(payload);
      } catch (e) {
        console.warn('页面刷新回调异常', e);
      }
    });
  },

  /**
   * 同步指定彩种最新开奖数据
   */
  async refreshDrawData(type) {
    const key = type || this.globalData.activeLottery || 'ssq';
    const current = this.globalData.lotteries[key];
    const result = await syncLatestFromApi(key, current.historyList);
    this.globalData.lotteries[key] = {
      historyList: result.list,
      lastSyncTime: result.lastSyncTime,
      dataSource: result.source
    };
    this.notifyListeners(result);
    return result;
  }
});
