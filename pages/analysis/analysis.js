const {
  analyzeBlueBalls,
  analyzeRedBalls,
  analyzeBlueMarkov
} = require('../../utils/analyzer');
const { drawTrendChart } = require('../../utils/chart');

const app = getApp();

Page({
  data: {
    chartMode: 'all',
    chartModes: [
      { key: 'all', label: '全部' },
      { key: 'red', label: '红球' },
      { key: 'blue', label: '蓝球' }
    ],
    blueAnalysis: null,
    markov: null,
    redHotList: [],
    redColdList: []
  },

  onShow() {
    this.computeAndRender();
  },

  onReady() {
    this.renderTrendCanvas();
  },

  /**
   * 重新计算统计数据并绘制走势图
   */
  computeAndRender() {
    const list = app.globalData.historyList || [];
    if (!list.length) return;

    const blueAnalysis = analyzeBlueBalls(list);
    const markov = analyzeBlueMarkov(list);
    const { hotList, coldList } = analyzeRedBalls(list);

    this.setData(
      {
        blueAnalysis,
        markov,
        redHotList: hotList,
        redColdList: coldList
      },
      () => {
        this.renderTrendCanvas();
      }
    );
  },

  /**
   * 切换走势图显示模式（全部 / 红球 / 蓝球）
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
    const list = app.globalData.historyList || [];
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
          count: 20
        });
      });
  }
});
