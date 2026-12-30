const dbService = require('../../utils/db-service.js');

Page({
  data: {
    favorites: [],
    loading: true
  },

  onLoad: function() { this.loadFavorites(); },
  onShow: function() { this.loadFavorites(); },

  loadFavorites: function() {
    var that = this;
    var userId = wx.getStorageSync('userId');
    this.setData({ loading: true });
    dbService.getUserFavorites(userId, function(err, data) {
      that.setData({ favorites: data || [], loading: false });
    });
  },

  handleStoryClick: function(e) {
    wx.navigateTo({ url: '/pages/story-detail/index?id=' + e.currentTarget.dataset.id });
  },

  handleRemoveFavorite: function(e) {
    var storyId = e.currentTarget.dataset.id;
    var that = this;
    wx.showModal({
      title: '提示', content: '确定要取消收藏吗？',
      success: function(res) {
        if (res.confirm) {
          var userId = wx.getStorageSync('userId');
          dbService.removeFavorite(userId, storyId, function(err, success) {
            if (success) { wx.showToast({ title: '已取消收藏', icon: 'success' }); that.loadFavorites(); }
            else { wx.showToast({ title: '操作失败', icon: 'none' }); }
          });
        }
      }
    });
  }
});
