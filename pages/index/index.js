const { generateFilteredRandomTicket, predictBySimpleAlgorithm } = require('../../utils/analyzer');
const { formatTicketCopyText } = require('../../utils/common');

const app = getApp();

Page({
  data: {
    totalIssues: 0,
    latestIssue: '--',
    latestDate: '',
    latestFront: [],
    latestBack: '',
    dataSource: '内置历史数据',
    syncing: false,
    randomTicket: null,
    activeStrategy: 'balanced',
    strategyList: [
      { key: 'balanced', label: '均衡加权' },
      { key: 'hot', label: '热号追击' },
      { key: 'cold', label: '冷号回补' }
    ],
    predictTicket: null
  },

  onLoad() {
    this._onDataUpdated = () => {
      this.hydrateOverview();
      this.onRunPredict();
    };
    app.subscribeDataUpdate(this._onDataUpdated);
    this.hydrateOverview();
    this.onRunPredict();
  },

  onUnload() {
    if (this._onDataUpdated) {
      app.unsubscribeDataUpdate(this._onDataUpdated);
    }
  },

  onShow() {
    this.hydrateOverview();
  },

  onPullDownRefresh() {
    this.onSyncLatest().finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  /**
   * 同步全局历史数据到页面概览
   */
  hydrateOverview() {
    const list = app.globalData.historyList || [];
    const latest = list[0];
    this.setData({
      totalIssues: list.length,
      latestIssue: latest ? latest.issue : '--',
      latestDate: latest ? latest.date : '',
      latestFront: latest ? latest.front : [],
      latestBack: latest ? latest.back : '',
      dataSource: app.globalData.dataSource || '内置历史数据'
    });
  },

  /**
   * 调用福彩双色球接口同步最新开奖
   */
  async onSyncLatest() {
    if (this.data.syncing) return;
    this.setData({ syncing: true });
    try {
      const res = await app.refreshDrawData();
      this.hydrateOverview();
      wx.showToast({
        title: res.message,
        icon: res.synced ? 'success' : 'none',
        duration: 2000
      });
    } finally {
      this.setData({ syncing: false });
    }
  },

  /**
   * 智能随机选号（过滤历史重复）
   */
  onGenerateRandom() {
    const list = app.globalData.historyList || [];
    const ticket = generateFilteredRandomTicket(list);
    this.setData({ randomTicket: null }, () => {
      this.setData({ randomTicket: ticket });
    });
  },

  /**
   * 切换轻量预测策略
   */
  onSelectStrategy(e) {
    const key = e.currentTarget.dataset.key;
    if (key === this.data.activeStrategy) return;
    this.setData({ activeStrategy: key }, () => {
      this.onRunPredict();
    });
  },

  /**
   * 运行轻量统计组合预测算法
   */
  onRunPredict() {
    const list = app.globalData.historyList || [];
    if (!list.length) return;
    const result = predictBySimpleAlgorithm(list, this.data.activeStrategy);
    this.setData({ predictTicket: null }, () => {
      this.setData({ predictTicket: result });
    });
  },

  /**
   * 一键复制选号结果
   */
  onCopyTicket(e) {
    const source = e.currentTarget.dataset.source;
    const target = source === 'random' ? this.data.randomTicket : this.data.predictTicket;
    if (!target) return;
    wx.setClipboardData({
      data: formatTicketCopyText(target.front, target.back),
      success() {
        wx.showToast({ title: '已复制到剪贴板', icon: 'success' });
      }
    });
  }
});
