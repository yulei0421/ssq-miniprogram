const { generateFilteredRandomTicket, predictBySimpleAlgorithm } = require('../../utils/analyzer');
const { formatTicketCopyText, getLotteryConfig } = require('../../utils/common');

const app = getApp();

Page({
  data: {
    activeLottery: 'ssq',
    lotteryName: '双色球',
    placeholderFront: [1, 2, 3, 4, 5, 6],
    placeholderBack: [1],
    totalIssues: 0,
    latestIssue: '--',
    latestDate: '',
    latestFront: [],
    latestBack: [],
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
    this._onDataUpdated = (payload) => {
      const currentType = app.globalData.activeLottery || 'ssq';
      if (!payload || payload.lotteryType === currentType) {
        this.hydrateOverview(false, true);
      }
    };
    app.subscribeDataUpdate(this._onDataUpdated);
    this.hydrateOverview(true, true);
  },

  onUnload() {
    if (this._onDataUpdated) {
      app.unsubscribeDataUpdate(this._onDataUpdated);
    }
  },

  onShow() {
    const switched = this.data.activeLottery !== app.globalData.activeLottery;
    if (switched) {
      this.hydrateOverview(true, true);
    } else {
      this.hydrateOverview(false, false);
    }
  },

  onPullDownRefresh() {
    this.onSyncLatest().finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  /**
   * 切换彩种（先触发滑块位移，再在下一帧一次性合并刷新数据，保证 60fps 丝滑体验）
   */
  onSwitchLottery(e) {
    const type = e.currentTarget.dataset.type;
    if (type === this.data.activeLottery) return;
    app.setActiveLottery(type);
    if (wx.vibrateShort) {
      wx.vibrateShort({ type: 'light' });
    }
    this.setData({ activeLottery: type });
    wx.nextTick(() => {
      this.hydrateOverview(true, true);
    });
  },

  /**
   * 同步全局历史数据到页面概览（支持单次 setData 合并更新推荐结果，避免闪烁）
   */
  hydrateOverview(resetRandom = false, withPredict = false) {
    const type = app.globalData.activeLottery || 'ssq';
    const cfg = getLotteryConfig(type);
    const state = app.getCurrentLotteryState(type);
    const list = state.historyList || [];
    const latest = list[0];

    const nextData = {
      activeLottery: type,
      lotteryName: cfg.name,
      placeholderFront: Array.from({ length: cfg.frontCount }, (_, i) => i + 1),
      placeholderBack: Array.from({ length: cfg.backCount }, (_, i) => i + 1),
      totalIssues: list.length,
      latestIssue: latest ? latest.issue : '--',
      latestDate: latest ? latest.date : '',
      latestFront: latest ? latest.front : [],
      latestBack: latest ? latest.back : [],
      dataSource: state.dataSource || '内置历史数据'
    };
    if (resetRandom) {
      nextData.randomTicket = null;
    }
    if (withPredict && list.length) {
      nextData.predictTicket = predictBySimpleAlgorithm(list, this.data.activeStrategy, type);
    }
    this.setData(nextData);
  },

  /**
   * 调用当前彩种官方接口同步最新开奖
   */
  async onSyncLatest() {
    if (this.data.syncing) return;
    const type = app.globalData.activeLottery || 'ssq';
    this.setData({ syncing: true });
    try {
      const res = await app.refreshDrawData(type);
      this.hydrateOverview(false);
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
    const type = app.globalData.activeLottery || 'ssq';
    const list = app.getCurrentLotteryState(type).historyList || [];
    const ticket = generateFilteredRandomTicket(list, type);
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
   * 运行轻量统计组合预测算法（直接原地替换数据，避免卡片塌陷闪动）
   */
  onRunPredict() {
    const type = app.globalData.activeLottery || 'ssq';
    const list = app.getCurrentLotteryState(type).historyList || [];
    if (!list.length) return;
    const result = predictBySimpleAlgorithm(list, this.data.activeStrategy, type);
    this.setData({ predictTicket: result });
  },

  /**
   * 一键复制选号结果
   */
  onCopyTicket(e) {
    const source = e.currentTarget.dataset.source;
    const target = source === 'random' ? this.data.randomTicket : this.data.predictTicket;
    if (!target) return;
    const type = app.globalData.activeLottery || 'ssq';
    wx.setClipboardData({
      data: formatTicketCopyText(target.front, target.back, type),
      success() {
        wx.showToast({ title: '已复制到剪贴板', icon: 'success' });
      }
    });
  }
});
