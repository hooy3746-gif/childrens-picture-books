/**
 * 阅读数据与偏好（从个人中心独立出来的页面）
 * 阅读统计 + 阅读偏好
 */
const dbService = require('../../utils/db-service.js');

Page({
  data: {
    loading: true,
    history: [],
    completedCount: 0,
    languages: ['中文', '英文', '双语'],
    selectedLanguage: 0,
    speeds: ['0.75x', '1.0x', '1.25x', '1.5x'],
    selectedSpeed: 1,
    osOptions: ['自动检测', 'Android', 'iOS', '其他'],
    selectedOS: 0,
    voiceStyles: ['温和', '活泼', '沉稳'],
    selectedVoiceStyle: 0
  },

  onLoad: function () {
    this.loadData();
  },

  onShow: function () {
    this.loadData();
  },

  loadData: function () {
    var that = this;
    var userId = wx.getStorageSync('userId');
    if (!userId) {
      that.setData({ loading: false });
      return;
    }

    that.setData({ loading: true });

    dbService.getReadingHistory(userId, function (err, history) {
      var completed = 0;
      if (history) {
        for (var i = 0; i < history.length; i++) {
          if (history[i].completed) completed++;
        }
      }
      that.setData({
        history: history || [],
        completedCount: completed,
        loading: false
      });
    });
  },

  handleLanguageChange: function (e) {
    this.setData({ selectedLanguage: parseInt(e.detail.value) });
    wx.showToast({ title: '语言偏好已更新', icon: 'success' });
  },

  handleSpeedChange: function (e) {
    this.setData({ selectedSpeed: parseInt(e.detail.value) });
    wx.showToast({ title: '播放速度已更新', icon: 'success' });
  },

  handleOSChange: function (e) {
    this.setData({ selectedOS: parseInt(e.detail.value) });
    wx.showToast({ title: '系统设置已更新', icon: 'success' });
  },

  handleVoiceStyleChange: function (e) {
    this.setData({ selectedVoiceStyle: parseInt(e.detail.value) });
    wx.showToast({ title: '语音风格已更新', icon: 'success' });
  }
});
