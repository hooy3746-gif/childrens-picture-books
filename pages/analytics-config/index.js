Page({
  data: {
    config: {
      trackDuration: true,
      trackPreferences: true,
      trackInteractions: true,
      trackTests: true,
      reportPeriod: 'weekly'
    }
  },

  onToggle(e) {
    const key = e.currentTarget.dataset.key;
    const value = e.detail.value;
    const config = { ...this.data.config, [key]: value };
    this.setData({ config });
    wx.setStorageSync('analyticsConfig', config);
  },

  setPeriod(e) {
    const period = e.currentTarget.dataset.period;
    const config = { ...this.data.config, reportPeriod: period };
    this.setData({ config });
    wx.setStorageSync('analyticsConfig', config);
  },

  exportData() {
    wx.showToast({ title: '数据导出中...', icon: 'loading' });
  },

  clearData() {
    wx.showModal({
      title: '确认清除',
      content: '确定要清除所有分析数据吗？',
      success: (res) => {
        if (res.confirm) {
          wx.showToast({ title: '数据已清除', icon: 'success' });
        }
      }
    });
  }
});
