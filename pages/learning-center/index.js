/**
 * 学习中心
 */
Page({
  data: {
    timelineEvents: []
  },

  onLoad: function () {
    this.loadTimeline();
  },

  onShow: function () {
    this.loadTimeline();
  },

  loadTimeline: function () {
    var that = this;
    var events = [];

    var testRecord = wx.getStorageSync('latest_test_record');
    if (testRecord) {
      events.push({
        id: 'test_' + testRecord.timestamp,
        title: '完成阅读能力测试',
        time: that.formatTime(testRecord.timestamp)
      });
    }

    var readCount = wx.getStorageSync('read_story_count') || 0;
    if (readCount > 0) {
      events.push({
        id: 'read_count',
        title: '累计阅读 ' + readCount + ' 个故事',
        time: '持续进行中'
      });
    }

    events.sort(function (a, b) {
      return b.id.localeCompare(a.id);
    });

    that.setData({ timelineEvents: events });
  },

  formatTime: function (timestamp) {
    if (!timestamp) return '';
    var date = new Date(timestamp);
    var month = date.getMonth() + 1;
    var day = date.getDate();
    return month + '月' + day + '日';
  },

  goToAbilityTest: function () {
    wx.navigateTo({ url: '/pages/ability-test/index' });
  },

  goToAbilityReport: function () {
    wx.navigateTo({ url: '/pages/ability-report/index' });
  },

  goToDataAnalytics: function () {
    wx.navigateTo({ url: '/pages/data-analytics/index' });
  },

  goToReadingReport: function () {
    wx.navigateTo({ url: '/pages/reading-report/index' });
  },

  goToAchievements: function () {
    wx.navigateTo({ url: '/pages/achievements/index' });
  },

  goToFavorites: function () {
    wx.navigateTo({ url: '/pages/favorites/index' });
  },

  goToDailyCheckin: function () {
    wx.navigateTo({ url: '/pages/daily-checkin/index' });
  }
});
