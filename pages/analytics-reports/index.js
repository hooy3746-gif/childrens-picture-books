Page({
  data: {
    loading: false,
    reports: [
      { id: 1, title: '第15周阅读报告', period: '周报', summary: '本周阅读5个故事，总时长120分钟', date: '2024-01-15' },
      { id: 2, title: '第14周阅读报告', period: '周报', summary: '本周阅读3个故事，总时长90分钟', date: '2024-01-08' },
      { id: 3, title: '12月月度报告', period: '月报', summary: '本月阅读15个故事，能力显著提升', date: '2024-01-01' }
    ]
  },

  onShow() {
    this.loadReports();
  },

  loadReports() {
    this.setData({ loading: false });
  },

  viewReport(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/report-detail/index?id=' + id });
  }
});
