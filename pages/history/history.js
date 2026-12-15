const { calcTicketMetrics } = require('../../utils/common');

const app = getApp();

Page({
  data: {
    keyword: '',
    currentPage: 1,
    pageSize: 20,
    totalPages: 1,
    filteredTotal: 0,
    pageItems: []
  },

  onShow() {
    this.updateList();
  },

  onPullDownRefresh() {
    app.refreshDrawData().then((res) => {
      this.updateList();
      wx.showToast({
        title: res.message,
        icon: res.synced ? 'success' : 'none'
      });
    }).finally(() => {
      wx.stopPullDownRefresh();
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
    const all = app.globalData.historyList || [];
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
      const m = calcTicketMetrics(item.front);
      return {
        ...item,
        sum: m.sum,
        oddEvenText: m.oddEvenText
      };
    });

    this.setData({
      currentPage: safePage,
      totalPages,
      filteredTotal: filtered.length,
      pageItems: slice
    });
  }
});
