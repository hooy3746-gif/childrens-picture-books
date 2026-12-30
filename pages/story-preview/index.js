var dbService = require('../../utils/db-service.js');

Page({
  data: {
    storyData: null,
    title: '',
    theme: '',
    ageGroup: '',
    segments: [],
    images: [],
    isSaving: false,
    saveStatus: '', // 保存状态：空、saving、success、error
    saveMessage: '' // 保存消息
  },

  onLoad: function() {
    var that = this;
    var storyData = wx.getStorageSync('currentGeneratedStory');
    
    if (!storyData) {
      wx.showToast({ title: '未找到故事数据', icon: 'none', duration: 2000 });
      setTimeout(function() {
        wx.navigateBack();
      }, 2000);
      return;
    }
    
    that.setData({
      storyData: storyData,
      title: storyData.title || '未命名故事',
      theme: storyData.theme || '',
      ageGroup: storyData.ageGroup || '4-6岁',
      segments: storyData.segments || [],
      images: storyData.images || []
    });
  },

  onSaveStory: function() {
    var that = this;
    var storyData = this.data.storyData;
    
    if (!storyData) {
      wx.showToast({ title: '故事数据不存在', icon: 'none', duration: 2000 });
      return;
    }
    
    // 更新保存状态为正在保存
    that.setData({
      isSaving: true,
      saveStatus: 'saving',
      saveMessage: '正在保存故事到云端...'
    });
    
    // 显示加载提示
    wx.showLoading({
      title: '正在保存...',
      mask: true
    });
    
    dbService.saveAIStory(storyData, function(err, result) {
      wx.hideLoading();
      
      if (err) {
        console.error('[故事预览] 保存失败:', err);
        that.setData({
          isSaving: false,
          saveStatus: 'error',
          saveMessage: err.message || '保存失败，请重试'
        });
        
        // 显示错误提示并提供重试选项
        wx.showModal({
          title: '保存失败',
          content: err.message || '保存失败，请检查网络后重试',
          confirmText: '重试',
          cancelText: '取消',
          success: function(res) {
            if (res.confirm) {
              // 用户点击重试
              that.onSaveStory();
            } else {
              // 用户取消，重置状态
              that.setData({
                saveStatus: '',
                saveMessage: ''
              });
            }
          }
        });
        return;
      }
      
      // 保存成功
      var storyId = result.id;
      var retryMsg = result.retryCount > 0 ? '（已重试' + result.retryCount + '次）' : '';
      
      that.setData({
        isSaving: false,
        saveStatus: 'success',
        saveMessage: '保存成功！' + retryMsg
      });
      
      // 清理本地存储
      wx.removeStorageSync('currentGeneratedStory');
      
      // 显示成功提示
      wx.showToast({
        title: '保存成功！',
        icon: 'success',
        duration: 2000
      });
      
      // 延迟跳转到详情页
      setTimeout(function() {
        wx.redirectTo({
          url: '/pages/story-detail/index?id=' + storyId
        });
      }, 2000);
    });
  },

  onRegenerate: function() {
    wx.navigateBack();
  }
});
