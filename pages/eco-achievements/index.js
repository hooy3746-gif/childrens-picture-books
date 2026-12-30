var dbService = require('../../utils/db-service.js');

Page({
  data: {
    stats: {
      todayPaperSaved: 0,
      weeklyPaperSaved: 0,
      totalLeaves: 0,
      totalTrees: 0,
      totalBooksCompleted: 0,
      currentStreak: 0,
      longestStreak: 0
    },
    achievements: [],
    leaderboard: [],
    loading: true,
    userId: ''
  },

  onShow: function() {
    this.loadEcoData();
  },

  loadEcoData: function() {
    var that = this;
    var userId = wx.getStorageSync('userId');
    
    if (!userId) {
      that.setData({ loading: false });
      return;
    }

    that.setData({ loading: true, userId: userId });

    dbService.getEcoStats(userId).then(function(userStats) {
      return dbService.getEcoAchievements(userId).then(function(achievementsData) {
        return dbService.getEcoLeaderboard(10).then(function(leaderboardData) {
          return {
            userStats: userStats,
            achievementsData: achievementsData,
            leaderboardData: leaderboardData
          };
        });
      });
    }).then(function(data) {
      var userStats = data.userStats;
      var achievementsData = data.achievementsData;
      var leaderboardData = data.leaderboardData;

      if (userStats) {
        // Format achievement dates
        var formattedAchievements = (achievementsData || []).map(function(item) {
          if (item.unlocked_at) {
            var d = new Date(item.unlocked_at);
            return Object.assign({}, item, {
              unlocked_at: (d.getMonth() + 1) + '月' + d.getDate() + '日'
            });
          }
          return item;
        });

        that.setData({
          stats: {
            todayPaperSaved: userStats.todayPaperSaved || 0,
            weeklyPaperSaved: userStats.weeklyPaperSaved || 0,
            totalPaperSaved: userStats.totalPaperSaved || userStats.totalLeaves || 0,
            totalLeaves: userStats.totalLeaves || 0,
            totalTrees: userStats.totalTrees || 0,
            totalBooksCompleted: userStats.totalBooksCompleted || 0,
            currentStreak: userStats.currentStreak || 0,
            longestStreak: userStats.longestStreak || 0
          },
          achievements: formattedAchievements,
          leaderboard: leaderboardData || [],
          loading: false
        });
      } else {
        that.setData({
          stats: {
            todayPaperSaved: 0,
            weeklyPaperSaved: 0,
            totalPaperSaved: 0,
            totalLeaves: 0,
            totalTrees: 0,
            totalBooksCompleted: 0,
            currentStreak: 0,
            longestStreak: 0
          },
          achievements: [],
          leaderboard: [],
          loading: false
        });
      }

      console.log('[EcoAchievements] 数据加载完成');
    }).catch(function(error) {
      console.error('[EcoAchievements] 加载环保数据失败:', error);
      wx.showToast({
        title: '加载失败，请重试',
        icon: 'none',
        duration: 2000
      });
      that.setData({ loading: false });
    });
  },

  onImageError: function(e) {
    var index = e.currentTarget.dataset.index;
    console.log('[成就] 勋章图片加载失败:', index);
  }
});
