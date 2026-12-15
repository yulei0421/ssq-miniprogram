const { loadInitialHistory, syncLatestFromApi } = require('./utils/api');

App({
  globalData: {
    historyList: [],
    lastSyncTime: '',
    dataSource: '内置历史数据'
  },

  listeners: [],

  onLaunch() {
    const initial = loadInitialHistory();
    this.globalData.historyList = initial.list;
    this.globalData.lastSyncTime = initial.lastSyncTime;
    this.globalData.dataSource = initial.source;

    // 启动时自动调用福彩双色球接口拉取最新开奖数据
    this.refreshDrawData();
  },

  /**
   * 订阅数据更新事件（供页面实时刷新）
   */
  subscribeDataUpdate(fn) {
    if (typeof fn === 'function' && !this.listeners.includes(fn)) {
      this.listeners.push(fn);
    }
  },

  unsubscribeDataUpdate(fn) {
    this.listeners = this.listeners.filter((item) => item !== fn);
  },

  /**
   * 同步最新双色球开奖数据（供启动自动同步及各页面复用）
   */
  async refreshDrawData() {
    const result = await syncLatestFromApi(this.globalData.historyList);
    this.globalData.historyList = result.list;
    this.globalData.lastSyncTime = result.lastSyncTime;
    this.globalData.dataSource = result.source;
    this.listeners.forEach((fn) => {
      try {
        fn(result);
      } catch (e) {
        console.warn('页面刷新回调异常', e);
      }
    });
    return result;
  }
});
