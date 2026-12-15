const {
  analyzeBackBalls,
  analyzeFrontBalls,
  analyzeBackMarkov
} = require('../../utils/analyzer');
const { getLotteryConfig } = require('../../utils/common');
const { drawTrendChart } = require('../../utils/chart');

const app = getApp();

Page({
  data: {
    activeLottery: 'ssq',
    frontLabel: '红球',
    backLabel: '蓝球',
    frontMax: 33,
    backMax: 16,
    chartMode: 'all',
    chartModes: [
      { key: 'all', label: '全部' },
      { key: 'red', label: '红球' },
      { key: 'blue', label: '蓝球' }
    ],
    backAnalysis: null,
    markov: null,
    frontHotList: [],
    frontColdList: []
  },

  onLoad() {
    this._onDataUpdated = (payload) => {
      const currentType = app.globalData.activeLottery || 'ssq';
      if (!payload || payload.lotteryType === currentType) {
        this.computeAndRender();
      }
    };
    app.subscribeDataUpdate(this._onDataUpdated);
  },

  onUnload() {
    if (this._onDataUpdated) {
      app.unsubscribeDataUpdate(this._onDataUpdated);
    }
  },

  onShow() {
    this.computeAndRender();
  },

  onReady() {
    this.renderTrendCanvas();
  },

  /**
   * 切换彩种（先触发滑块平滑滑动，再在下一帧渲染统计与走势图）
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
      this.computeAndRender();
    });
  },

  /**
   * 重新计算统计数据并绘制走势图
   */
  computeAndRender() {
    const type = app.globalData.activeLottery || 'ssq';
    const cfg = getLotteryConfig(type);
    const list = app.getCurrentLotteryState(type).historyList || [];
    if (!list.length) return;

    const backAnalysis = analyzeBackBalls(list, type);
    const markov = analyzeBackMarkov(list, type);
    const { hotList, coldList } = analyzeFrontBalls(list, type);

    this.setData(
      {
        activeLottery: type,
        frontLabel: cfg.frontLabel,
        backLabel: cfg.backLabel,
        frontMax: cfg.frontMax,
        backMax: cfg.backMax,
        chartModes: [
          { key: 'all', label: '全部' },
          { key: 'red', label: cfg.frontLabel },
          { key: 'blue', label: cfg.backLabel }
        ],
        backAnalysis,
        markov,
        frontHotList: hotList,
        frontColdList: coldList
      },
      () => {
        this.renderTrendCanvas();
      }
    );
  },

  /**
   * 切换走势图显示模式
   */
  onSwitchChartMode(e) {
    const mode = e.currentTarget.dataset.mode;
    if (mode === this.data.chartMode) return;
    this.setData({ chartMode: mode }, () => {
      this.renderTrendCanvas();
    });
  },

  /**
   * 渲染 Canvas 2D 双轴走势图
   */
  renderTrendCanvas() {
    const type = app.globalData.activeLottery || 'ssq';
    const list = app.getCurrentLotteryState(type).historyList || [];
    if (!list.length) return;

    const query = wx.createSelectorQuery().in(this);
    query
      .select('#trendCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) return;
        const canvas = res[0].node;
        const { width, height } = res[0];
        const sysInfo = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        const dpr = sysInfo.pixelRatio || 2;

        drawTrendChart(canvas, list, {
          width,
          height,
          dpr,
          mode: this.data.chartMode,
          count: 20,
          lotteryType: type
        });
      });
  }
});
