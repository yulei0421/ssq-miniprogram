const { calcTicketMetrics, getLotteryConfig } = require('../../utils/common');

const app = getApp();

Page({
  data: {
    activeLottery: 'ssq',
    lotteryName: '双色球',
    keyword: '',
    currentPage: 1,
    pageSize: 20,
    totalPages: 1,
    filteredTotal: 0,
    pageItems: []
  },

  onLoad() {
    this._onDataUpdated = (payload) => {
      const currentType = app.globalData.activeLottery || 'ssq';
      if (!payload || payload.lotteryType === currentType) {
        this.updateList();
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
    const switched = this.data.activeLottery !== app.globalData.activeLottery;
    if (switched) {
      this.setData({ currentPage: 1, keyword: '' }, () => this.updateList());
    } else {
      this.updateList();
    }
  },

  onPullDownRefresh() {
    const type = app.globalData.activeLottery || 'ssq';
    app
      .refreshDrawData(type)
      .then((res) => {
        this.updateList();
        wx.showToast({
          title: res.message,
          icon: res.synced ? 'success' : 'none'
        });
      })
      .finally(() => {
        wx.stopPullDownRefresh();
      });
  },

  onSwitchLottery(e) {
    const type = e.currentTarget.dataset.type;
    if (type === this.data.activeLottery) return;
    app.setActiveLottery(type);
    if (wx.vibrateShort) {
      wx.vibrateShort({ type: 'light' });
    }
    this.setData({ activeLottery: type, currentPage: 1, keyword: '' });
    wx.nextTick(() => {
      this.updateList();
    });
  },

  onSearchInput(e) {
    this.setData(
      {
        keyword: (e.detail.value || '').trim(),
        currentPage: 1
      },
      () => {
        this.updateList();
      }
    );
  },

  onClearSearch() {
    this.setData({ keyword: '', currentPage: 1 }, () => {
      this.updateList();
    });
  },

  onPrevPage() {
    if (this.data.currentPage <= 1) return;
    this.setData({ currentPage: this.data.currentPage - 1 }, () => {
      this.updateList();
      wx.pageScrollTo({ scrollTop: 0, duration: 200 });
    });
  },

  onNextPage() {
    if (this.data.currentPage >= this.data.totalPages) return;
    this.setData({ currentPage: this.data.currentPage + 1 }, () => {
      this.updateList();
      wx.pageScrollTo({ scrollTop: 0, duration: 200 });
    });
  },

  /**
   * 过滤并分页计算当前页展示数据
   */
  updateList() {
    const type = app.globalData.activeLottery || 'ssq';
    const cfg = getLotteryConfig(type);
    const all = app.getCurrentLotteryState(type).historyList || [];
    const kw = this.data.keyword.toLowerCase();
    const filtered = kw
      ? all.filter(
          (item) =>
            String(item.issue).toLowerCase().includes(kw) ||
            String(item.date).toLowerCase().includes(kw)
        )
      : all;

    const totalPages = Math.max(1, Math.ceil(filtered.length / this.data.pageSize));
    const safePage = Math.min(this.data.currentPage, totalPages);
    const start = (safePage - 1) * this.data.pageSize;
    const slice = filtered.slice(start, start + this.data.pageSize).map((item) => {
      const m = calcTicketMetrics(item.front, type);
      return {
        ...item,
        sum: m.sum,
        oddEvenText: m.oddEvenText
      };
    });

    this.setData({
      activeLottery: type,
      lotteryName: cfg.name,
      currentPage: safePage,
      totalPages,
      filteredTotal: filtered.length,
      pageItems: slice
    });
  }
});
