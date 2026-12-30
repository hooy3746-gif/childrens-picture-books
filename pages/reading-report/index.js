const dbService = require('../../utils/db-service.js');

Page({
  data: {
    loading: true,
    stats: { totalDuration: 0, completedCount: 0, totalCount: 0, favoriteCount: 0, correctAnswerRate: 0 },
    recentStories: [],
    formatDuration: '0分钟',
    progressPercent: 0,
    encouragementText: ''
  },

  onLoad: function() { this.loadData(); },
  onShow: function() { this.loadData(); },

  loadData: function() {
    var that = this;
    var userId = wx.getStorageSync('userId');
    this.setData({ loading: true });
    dbService.getReadingStats(userId, function(err, stats) {
      if (stats) {
        that.setData({ stats: stats });
      }
      dbService.getRecentStories(userId, 5, function(err2, stories) {
        var s = that.data.stats;
        var total = s.totalDuration || 0;
        var hours = Math.floor(total / 3600);
        var minutes = Math.floor((total % 3600) / 60);
        var duration = hours > 0 ? hours + '小时' + minutes + '分钟' : minutes + '分钟';
        var pct = s.totalCount > 0 ? Math.round((s.completedCount / s.totalCount) * 100) : 0;
        var enc = '';
        if (s.completedCount === 0) enc = '开始你的阅读之旅吧！每天听一个故事，让知识伴随成长。';
        else if (s.completedCount < 5) enc = '很棒的开始！继续保持阅读习惯，你会收获更多精彩故事。';
        else if (s.completedCount < 10) enc = '你已经完成了很多故事！坚持下去，你会成为故事大王。';
        else enc = '太厉害了！你已经是一个真正的阅读小达人了！';
        that.setData({
          recentStories: stories || [],
          formatDuration: duration,
          progressPercent: pct,
          encouragementText: enc,
          loading: false
        });
      });
    });
  },

  handleStoryClick: function(e) {
    wx.navigateTo({ url: '/pages/story-detail/index?id=' + e.currentTarget.dataset.id });
  }
});
