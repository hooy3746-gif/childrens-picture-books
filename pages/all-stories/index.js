/**
 * 更多故事 —— 全部故事列表
 * 搜索 + 筛选 + 全部故事网格 + 下拉刷新
 */

var app = getApp();
var dbService = require('../../utils/db-service.js');
var UNSTABLE_IMAGE_DOMAINS = ['pixabay.com', 'unsplash.com', 'images.unsplash.com', 'cdn.pixabay.com'];
var TRUSTED_IMAGE_DOMAINS = ['miaoda-site-img.cdn.bcebos.com', 'bcebos.com', 'qpic.cn', 'wx.qlogo.cn'];

Page({
  data: {
    isLoggedIn: false,
    stories: [],
    filteredStories: [],
    sectionTitle: '全部故事',
    userPictureBooks: [],
    loading: true,
    searchText: '',
    selectedAgeGroup: '',
    selectedLanguage: '',
    selectedStoryType: '',
    isOnline: true,
    refresherTriggered: false,
    ageGroups: ['1-3 岁', '4-6 岁', '7-9 岁', '10-12 岁'],
    languages: ['中文', '英文', '双语'],
    storyTypes: [
      { value: 'featured', label: '精选故事', icon: '/assets/icons/2b50.png' },
      { value: 'interactive', label: '互动故事', icon: '/assets/icons/1f3ae.png' },
      { value: 'user_generated', label: 'Q 版形象故事', icon: '/assets/icons/1f3a8.png' }
    ]
  },

  onLoad: function () {
    this.checkLoginStatus();
    this.loadStories();
    this.loadUserPictureBooks();
  },

  onShow: function () {
    this.checkLoginStatus();
  },

  // 下拉刷新
  onRefresh: function () {
    var that = this;
    this.setData({ refresherTriggered: true });
    this.loadStories();
    setTimeout(function () {
      that.setData({ refresherTriggered: false });
    }, 1200);
  },

  // 检查登录状态
  checkLoginStatus: function () {
    var that = this;
    var loginState = wx.getStorageSync('login_state');
    var isLoggedIn = false;

    if (loginState) {
      var now = Date.now();
      if (!loginState.expireTime || now <= loginState.expireTime) {
        var oneDay = 24 * 60 * 60 * 1000;
        if (loginState.expireTime && loginState.expireTime - now < oneDay) {
          loginState.expireTime = now + 7 * 24 * 60 * 60 * 1000;
          loginState.loginTime = now;
          wx.setStorageSync('login_state', loginState);
        }
        isLoggedIn = !!(loginState.userId || loginState.openId);
      } else {
        wx.removeStorageSync('login_state');
      }
    }

    if (!isLoggedIn) {
      var userInfo = wx.getStorageSync('userInfo');
      var token = wx.getStorageSync('authToken');
      isLoggedIn = !!(userInfo && token);
    }

    that.setData({ isLoggedIn: isLoggedIn });
  },

  // 检查图片URL是否有效
  isSafeImageUrl: function (url) {
    if (!url || typeof url !== 'string') {
      return false;
    }

    if (url.indexOf('cloud://') === 0) {
      return true;
    }

    if (url.indexOf('http://127.0.0.1') === 0 || url.indexOf('http://localhost') === 0 || url.indexOf('__tmp__') > -1) {
      return false;
    }

    if (url.indexOf('http://') !== 0 && url.indexOf('https://') !== 0) {
      return false;
    }

    for (var i = 0; i < UNSTABLE_IMAGE_DOMAINS.length; i++) {
      if (url.indexOf(UNSTABLE_IMAGE_DOMAINS[i]) > -1) {
        return false;
      }
    }

    for (var j = 0; j < TRUSTED_IMAGE_DOMAINS.length; j++) {
      if (url.indexOf(TRUSTED_IMAGE_DOMAINS[j]) > -1) {
        return true;
      }
    }

    return false;
  },

  // 获取备用图片
  getFallbackImage: function (index) {
    var fallbackImages = [
      'https://miaoda-site-img.cdn.bcebos.com/images/8c7a7489-b04c-49f5-88f1-07ce36833771.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/74b4c7e3-dffc-4983-a6b8-9e733aa56c2d.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/277bdc36-1117-4af3-aab7-f48f24106a47.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/09dac278-3ab7-4890-b4e0-0f608cfd40be.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/3381caed-98b4-4b89-bf5e-c4a2fd0d10e9.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/415c8653-cb04-4cbf-834c-ee4f0c16a5d4.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/ccfd5613-a60c-4a2b-9b9f-a36014f60329.jpg'
    ];
    return fallbackImages[index % fallbackImages.length];
  },

  // 加载故事列表
  loadStories: function () {
    var that = this;
    that.setData({ loading: true });

    wx.getNetworkType({
      success: function (res) {
        var isOnline = res.networkType !== 'none';
        that.setData({ isOnline: isOnline });

        if (!isOnline) {
          wx.showToast({ title: '网络未连接', icon: 'none' });
          that.setData({ loading: false });
          return;
        }

        var timeoutId = setTimeout(function () {
          if (that.data.loading) {
            that.setData({
              stories: [],
              filteredStories: [],
              sectionTitle: '全部故事',
              loading: false
            });
          }
        }, 15000);

        var db = wx.cloud.database();
        db.collection('stories').get({
          success: function (res) {
            clearTimeout(timeoutId);
            var baseStories = res.data || [];
            var processedStories = baseStories.map(function (story, index) {
              var safeStory = { ...story };
              if (safeStory.cover_image && !that.isSafeImageUrl(safeStory.cover_image)) {
                safeStory.cover_image = that.getFallbackImage(index);
              } else if (!safeStory.cover_image) {
                safeStory.cover_image = that.getFallbackImage(index);
              }
              return safeStory;
            });
            that.setData({
              stories: processedStories,
              loading: false
            });
            that.mergeUserPictureBooks();
          },
          fail: function (err) {
            clearTimeout(timeoutId);
            console.error('[更多故事] 加载故事失败:', err);
            that.setData({ loading: false, stories: [], filteredStories: [] });
            that.mergeUserPictureBooks();
          }
        });
      },
      fail: function () {
        that.setData({ isOnline: false, loading: false });
        that.mergeUserPictureBooks();
      }
    });
  },

  // 合并用户绘本到故事列表
  mergeUserPictureBooks: function () {
    var that = this;
    var baseStories = that.data.stories || [];
    var userBooks = that.data.userPictureBooks || [];

    var bookStories = userBooks.map(function (book, index) {
      var coverImage = book.cover_image || '';
      if (coverImage && !that.isSafeImageUrl(coverImage)) {
        coverImage = that.getFallbackImage(baseStories.length + index);
      } else if (!coverImage) {
        coverImage = that.getFallbackImage(baseStories.length + index);
      }

      return {
        id: book.id,
        _id: book._id || book.id,
        title: book.title || '我的绘本',
        cover_image: coverImage,
        age_group: book.child_age || '4-6岁',
        language: '中文',
        story_type: 'user_generated',
        duration_minutes: book.pages ? book.pages.length : 5,
        scene: '随时',
        description: '专属于' + (book.child_name || '小朋友') + '的Q版绘本',
        created_at: book.created_at,
        is_picture_book: true,
        book_data: book
      };
    });

    var allStories = bookStories.concat(baseStories);
    that.setData({ stories: allStories });
    that.filterStories();
  },

  // 加载用户绘本
  loadUserPictureBooks: async function () {
    var that = this;
    if (!that.data.isLoggedIn) {
      that.setData({ userPictureBooks: [] });
      return;
    }

    try {
      const userId = wx.getStorageSync('userId') || wx.getStorageSync('openid');
      if (userId) {
        const books = await dbService.getUserPictureBooks(userId);
        that.setData({ userPictureBooks: books || [] }, function () {
          that.mergeUserPictureBooks();
        });
      }
    } catch (error) {
      console.error('[更多故事] 加载用户绘本失败:', error);
      that.setData({ userPictureBooks: [] }, function () {
        that.mergeUserPictureBooks();
      });
    }
  },

  // 搜索输入
  onSearchInput: function (e) {
    this.setData({ searchText: e.detail.value });
    this.filterStories();
  },

  // 选择年龄段
  selectAgeGroup: function (e) {
    this.setData({ selectedAgeGroup: e.currentTarget.dataset.value });
    this.filterStories();
  },

  // 选择语言
  selectLanguage: function (e) {
    this.setData({ selectedLanguage: e.currentTarget.dataset.value });
    this.filterStories();
  },

  // 选择故事类型
  selectStoryType: function (e) {
    this.setData({ selectedStoryType: e.currentTarget.dataset.value });
    this.filterStories();
  },

  // 筛选故事
  filterStories: function () {
    var that = this;
    var stories = that.data.stories || [];
    var searchText = (that.data.searchText || '').toLowerCase();
    var selectedAgeGroup = that.data.selectedAgeGroup;
    var selectedLanguage = that.data.selectedLanguage;
    var selectedStoryType = that.data.selectedStoryType;

    var filtered = stories;

    if (searchText) {
      filtered = filtered.filter(function (story) {
        return (story.title || '').toLowerCase().indexOf(searchText) !== -1;
      });
    }

    if (selectedAgeGroup) {
      filtered = filtered.filter(function (story) {
        return story.age_group === selectedAgeGroup;
      });
    }

    if (selectedLanguage) {
      filtered = filtered.filter(function (story) {
        return story.language === selectedLanguage;
      });
    }

    if (selectedStoryType) {
      filtered = filtered.filter(function (story) {
        return story.story_type === selectedStoryType;
      });
    }

    var sectionTitle = '全部故事 (' + filtered.length + ')';
    if (selectedStoryType === 'featured') {
      sectionTitle = '精选故事 (' + filtered.length + ')';
    } else if (selectedStoryType === 'interactive') {
      sectionTitle = '互动故事 (' + filtered.length + ')';
    } else if (selectedStoryType === 'user_generated') {
      sectionTitle = 'Q版形象故事 (' + filtered.length + ')';
    }
    that.setData({ filteredStories: filtered, sectionTitle: sectionTitle });
  },

  // 故事/绘本点击
  handleStoryClick: function (e) {
    var story = e.currentTarget.dataset.story;

    if (story.is_picture_book) {
      var that = this;
      that.checkLoginAndRedirect(function () {
        wx.navigateTo({
          url: '/pages/picture-book-detail/index?id=' + story.id,
          fail: function () {
            wx.showToast({ title: '跳转失败', icon: 'none' });
          }
        });
      });
    } else {
      wx.navigateTo({
        url: '/pages/story-detail/index?id=' + story.id,
        fail: function () {
          wx.showToast({ title: '跳转失败', icon: 'none' });
        }
      });
    }
  },

  // 登录验证工具函数
  checkLoginAndRedirect: function (callback) {
    var that = this;
    if (!that.data.isLoggedIn) {
      wx.showModal({
        title: '温馨提示',
        content: '请先登录账号以使用AI生成功能',
        showCancel: false,
        confirmText: '去登录',
        success: function (res) {
          if (res.confirm) {
            wx.navigateTo({ url: '/pages/login/index' });
          }
        }
      });
      return false;
    }
    if (callback && typeof callback === 'function') {
      callback();
    }
    return true;
  },

  // 图片加载失败处理
  onImageError: function (e) {
    var index = e.currentTarget.dataset.index;
    var stories = this.data.filteredStories;
    if (index !== undefined && index < stories.length) {
      var key = 'filteredStories[' + index + ']._imageError';
      this.setData({ [key]: true });
    }
  }
});
