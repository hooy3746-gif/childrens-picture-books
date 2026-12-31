/**
 * 灵犀绘梦 - 首页
 * AI陪伴，绘出童年梦想
 */

var app = getApp();
var dbService = require('../../utils/db-service.js');
var checkinService = require('../../utils/checkin-service.js');
var UNSTABLE_IMAGE_DOMAINS = ['pixabay.com', 'unsplash.com', 'images.unsplash.com', 'cdn.pixabay.com'];
var TRUSTED_IMAGE_DOMAINS = ['miaoda-site-img.cdn.bcebos.com', 'bcebos.com', 'qpic.cn', 'wx.qlogo.cn'];

Page({
  data: {
    isLoggedIn: false,
    stories: [],
    filteredStories: [],
    displayStories: [],
    moreStoriesHint: false,
    pullUpHeight: 0,
    pullUpRelease: false,
    refresherTriggered: false,
    sectionTitle: '全部故事',
    userPictureBooks: [],
    loading: true,
    searchText: '',
    selectedAgeGroup: '',
    selectedLanguage: '',
    selectedStoryType: '',
    recommendedScene: '',
    isOnline: true,
    checkin: {
      checkedToday: false,
      currentStreak: 0,
      totalDays: 0,
      loaded: false
    },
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
    this.setRecommendedScene();
    this.loadStories();
    this.loadUserPictureBooks();
    this.loadCheckinStatus();
  },

  onShow: function () {
    this.checkLoginStatus();
    this.setRecommendedScene();
    this.loadStories();
    this.loadUserPictureBooks();
    this.loadCheckinStatus();
    // 从「更多故事」返回：重置触底待命 + 防重复跳转
    this._navigatingMore = false;
    this._bottomArmed = false;
    this._bottomArmedAt = 0;
    if (this.data.moreStoriesHint || this.data.pullUpHeight) {
      this.setData({ moreStoriesHint: false, pullUpHeight: 0, pullUpRelease: false });
    }
  },

  // 加载每日签到状态（首页签到横幅）
  loadCheckinStatus: function () {
    var that = this;

    if (!that.data.isLoggedIn) {
      that.setData({ checkin: { checkedToday: false, currentStreak: 0, totalDays: 0, loaded: false } });
      return;
    }

    var userId = wx.getStorageSync('userId') || wx.getStorageSync('openid');
    if (!userId) {
      that.setData({ checkin: { checkedToday: false, currentStreak: 0, totalDays: 0, loaded: true } });
      return;
    }

    checkinService.getCheckinStatus(userId).then(function (status) {
      that.setData({
        checkin: {
          checkedToday: !!(status && status.checkedToday),
          currentStreak: (status && status.currentStreak) || 0,
          totalDays: (status && status.totalDays) || 0,
          loaded: true
        }
      });
    }).catch(function (error) {
      console.warn('[首页] 签到状态加载失败:', error && error.message ? error.message : error);
      that.setData({ 'checkin.loaded': true });
    });
  },

  // 检查登录状态
  checkLoginStatus: function () {
    var that = this;
    
    // 优先检查 Taro 项目标准的 login_state
    var loginState = wx.getStorageSync('login_state');
    var isLoggedIn = false;
    
    if (loginState) {
      // 检查是否过期
      var now = Date.now();
      if (!loginState.expireTime || now <= loginState.expireTime) {
        // 如果凭证在 1 天内过期，自动刷新有效期
        var oneDay = 24 * 60 * 60 * 1000;
        if (loginState.expireTime && loginState.expireTime - now < oneDay) {
          loginState.expireTime = now + 7 * 24 * 60 * 60 * 1000;
          loginState.loginTime = now;
          wx.setStorageSync('login_state', loginState);
          console.log('[首页] 自动刷新登录凭证有效期');
        }
        
        isLoggedIn = !!(loginState.userId || loginState.openId);
        console.log('[首页] 通过 login_state 验证登录状态:', isLoggedIn);
      } else {
        console.log('[首页] 登录凭证已过期');
        // 清除过期的登录状态
        wx.removeStorageSync('login_state');
      }
    }
    
    // 如果 login_state 不存在或已过期，尝试兼容性检查
    if (!isLoggedIn) {
      var userInfo = wx.getStorageSync('userInfo');
      var token = wx.getStorageSync('authToken');
      isLoggedIn = !!(userInfo && token);
      if (isLoggedIn) {
        console.log('[首页] 通过兼容性方式验证登录状态');
      }
    }
    
    that.setData({ isLoggedIn: isLoggedIn });
    console.log('[首页] 最终登录状态:', isLoggedIn);
  },

  // 获取推荐场景
  setRecommendedScene: function () {
    var hour = new Date().getHours();
    var scene = '随时';
    if (hour >= 6 && hour < 9) {
      scene = '起床';
    } else if (hour >= 12 && hour < 14) {
      scene = '午休';
    } else if (hour >= 20 || hour < 6) {
      scene = '睡前';
    }
    this.setData({ recommendedScene: scene });
  },

  // 检查图片URL是否有效
  isSafeImageUrl: function (url) {
    if (!url || typeof url !== 'string') {
      return false;
    }

    if (url.indexOf('cloud://') === 0) {
      return true;
    }

    // 过滤本地临时文件路径
    if (url.indexOf('http://127.0.0.1') === 0 || url.indexOf('http://localhost') === 0 || url.indexOf('__tmp__') > -1) {
      return false;
    }

    // 过滤无效的协议
    if (url.indexOf('http://') !== 0 && url.indexOf('https://') !== 0) {
      return false;
    }

    // 过滤不稳定图床
    for (var i = 0; i < UNSTABLE_IMAGE_DOMAINS.length; i++) {
      if (url.indexOf(UNSTABLE_IMAGE_DOMAINS[i]) > -1) {
        return false;
      }
    }

    // 仅放行可信域名，避免白名单拦截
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

    // 检查网络
    wx.getNetworkType({
      success: function (res) {
        var isOnline = res.networkType !== 'none';
        that.setData({ isOnline: isOnline });

        if (!isOnline) {
          wx.showToast({ title: '网络未连接', icon: 'none' });
          that.setData({ loading: false });
          return;
        }

        // 超时保护：15秒后自动取消加载状态
        var timeoutId = setTimeout(function () {
          if (that.data.loading) {
            console.warn('[首页] 故事加载超时，使用空数据');
            that.setData({
              stories: [],
              filteredStories: [],
              displayStories: [],
    sectionTitle: '全部故事',
              loading: false
            });
          }
        }, 15000);

        // 从云数据库加载故事
        var db = wx.cloud.database();
        db.collection('stories').get({
          success: function (res) {
            clearTimeout(timeoutId);
            var baseStories = res.data || [];
            // 过滤和修复无效的图片URL
            var processedStories = baseStories.map(function(story, index) {
              var safeStory = { ...story };
              if (safeStory.cover_image && !that.isSafeImageUrl(safeStory.cover_image)) {
                console.log('[首页] 替换无效的故事图片:', story.cover_image);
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
            // 加载完基础故事后，合并用户绘本
            that.mergeUserPictureBooks();
          },
          fail: function (err) {
            clearTimeout(timeoutId);
            console.error('加载故事失败:', err);
            that.setData({ loading: false, stories: [], filteredStories: [], displayStories: [] });
            // 即使基础故事加载失败，也尝试合并用户绘本
            that.mergeUserPictureBooks();
          }
        });
      },
      fail: function () {
        that.setData({ isOnline: false, loading: false });
        // 无网络时也尝试合并用户绘本
        that.mergeUserPictureBooks();
      }
    });
  },

  // 合并用户绘本到故事列表
  mergeUserPictureBooks: function () {
    var that = this;
    var baseStories = that.data.stories || [];
    var userBooks = that.data.userPictureBooks || [];

    // 将绘本转换成故事格式，同时确保图片安全
    var bookStories = userBooks.map(function(book, index) {
      var coverImage = book.cover_image || '';
      // 检查并修复绘本的封面图片
      if (coverImage && !that.isSafeImageUrl(coverImage)) {
        console.log('[首页] 替换无效的绘本图片:', coverImage);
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
        is_picture_book: true, // 标识这是绘本
        book_data: book // 保存原始绘本数据
      };
    });

    // 合并：用户绘本放前面，基础故事放后面
    var allStories = bookStories.concat(baseStories);
    
    that.setData({
      stories: allStories,
      filteredStories: allStories,
      displayStories: allStories.slice(0, 6)
    });
    
    console.log('[首页] 合并故事列表完成:', allStories.length, '个内容');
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
        console.log('[首页] 加载用户绘本:', books);
        that.setData({ userPictureBooks: books || [] }, function() {
          // 绘本加载完成后，合并到故事列表
          that.mergeUserPictureBooks();
        });
      }
    } catch (error) {
      console.error('[首页] 加载用户绘本失败:', error);
      that.setData({ userPictureBooks: [] }, function() {
        // 即使失败也尝试合并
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
    var stories = that.data.stories;
    var searchText = that.data.searchText.toLowerCase();
    var selectedAgeGroup = that.data.selectedAgeGroup;
    var selectedLanguage = that.data.selectedLanguage;
    var selectedStoryType = that.data.selectedStoryType;

    var filtered = stories;

    if (searchText) {
      filtered = filtered.filter(function (story) {
        return story.title.toLowerCase().indexOf(searchText) !== -1;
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
    that.setData({
      filteredStories: filtered,
      displayStories: filtered.slice(0, 6),
      sectionTitle: sectionTitle
    });
  },

  // 场景推荐
  handleSceneRecommend: function () {
    var that = this;
    that.setData({ loading: true });
    var targetScene = that.data.recommendedScene;

    // 获取基础故事
    var db = wx.cloud.database();
    db.collection('stories').where({
      scene: targetScene
    }).get({
      success: function (res) {
        var baseStories = res.data || [];
        var userBooks = that.data.userPictureBooks || [];
        var finalStories = [];

        // 处理基础故事的图片
        var processedBaseStories = baseStories.map(function(story, index) {
          var safeStory = { ...story };
          if (safeStory.cover_image && !that.isSafeImageUrl(safeStory.cover_image)) {
            console.log('[首页] 场景推荐：替换无效图片:', story.cover_image);
            safeStory.cover_image = that.getFallbackImage(index);
          } else if (!safeStory.cover_image) {
            safeStory.cover_image = that.getFallbackImage(index);
          }
          return safeStory;
        });

        if (targetScene === '随时') {
          // '随时'场景：显示所有内容
          var bookStories = userBooks.map(function(book, index) {
            var coverImage = book.cover_image || '';
            if (coverImage && !that.isSafeImageUrl(coverImage)) {
              console.log('[首页] 场景推荐：替换无效绘本图片:', coverImage);
              coverImage = that.getFallbackImage(processedBaseStories.length + index);
            } else if (!coverImage) {
              coverImage = that.getFallbackImage(processedBaseStories.length + index);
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
          finalStories = bookStories.concat(processedBaseStories);
        } else {
          // 特定场景：只显示对应场景的基础故事
          finalStories = processedBaseStories;
        }

        that.setData({
          filteredStories: finalStories,
          displayStories: finalStories.slice(0, 6),
          loading: false
        });
        wx.showToast({
          title: '为您推荐' + targetScene + '故事',
          icon: 'success'
        });
      },
      fail: function (err) {
        console.error('[首页] 场景推荐加载失败:', err);
        that.setData({ loading: false });
        wx.showToast({
          title: '加载失败',
          icon: 'none'
        });
      }
    });
  },

  // 故事/绘本点击
  handleStoryClick: function (e) {
    var story = e.currentTarget.dataset.story;
    
    // 检查是否是绘本
    if (story.is_picture_book) {
      var that = this;
      that.checkLoginAndRedirect(function() {
        wx.navigateTo({
          url: '/pages/picture-book-detail/index?id=' + story.id,
          success: function () {
            console.log('跳转绘本详情成功');
          },
          fail: function (err) {
            console.error('跳转绘本详情失败:', err);
            wx.showToast({ title: '跳转失败', icon: 'none' });
          }
        });
      });
    } else {
      // 普通故事
      wx.navigateTo({
        url: '/pages/story-detail/index?id=' + story.id,
        success: function () {
          console.log('跳转故事详情成功');
        },
        fail: function (err) {
          console.error('跳转故事详情失败:', err);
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
    // 已登录，执行回调函数
    if (callback && typeof callback === 'function') {
      callback();
    }
    return true;
  },

  // 导航方法
  goToLogin: function () {
    wx.navigateTo({ url: '/pages/login/index' });
  },
  goToAiStoryGenerator: function () {
    var that = this;
    that.checkLoginAndRedirect(function() {
      wx.navigateTo({ url: '/pages/ai-story-generator/index' });
    });
  },
  goToPictureBookGenerator: function () {
    var that = this;
    that.checkLoginAndRedirect(function() {
      wx.navigateTo({ url: '/pages/picture-book-generator/index' });
    });
  },
  goToMyPictureBooks: function () {
    var that = this;
    that.checkLoginAndRedirect(function() {
      wx.navigateTo({ url: '/pages/my-picture-books/index' });
    });
  },
  goToAbilityReport: function () {
    var that = this;
    that.checkLoginAndRedirect(function() {
      wx.navigateTo({ url: '/pages/ability-report/index' });
    });
  },
  goToDataAnalytics: function () {
    var that = this;
    that.checkLoginAndRedirect(function() {
      wx.navigateTo({ url: '/pages/data-analytics/index' });
    });
  },
  goToAbilityTest: function () {
    var that = this;
    that.checkLoginAndRedirect(function() {
      wx.navigateTo({ url: '/pages/ability-test/index' });
    });
  },
  goToAiChat: function () {
    var that = this;
    that.checkLoginAndRedirect(function() {
      console.log('[首页] 跳转到 AI 聊天页面');
      wx.navigateTo({ url: '/pages/ai-chat/index' });
    });
  },
  goToAiDrawing: function () {
    var that = this;
    that.checkLoginAndRedirect(function() {
      console.log('[首页] 跳转到 AI 创意画板');
      wx.navigateTo({ url: '/pages/ai-drawing/index' });
    });
  },
  goToPictureBookVideo: function () {
    var that = this;
    that.checkLoginAndRedirect(function() {
      console.log('[首页] 跳转到绘本动画视频');
      wx.navigateTo({ url: '/pages/picture-book-video/index' });
    });
  },
  goToDailyCheckin: function () {
    var that = this;
    that.checkLoginAndRedirect(function() {
      console.log('[首页] 跳转到每日签到');
      wx.navigateTo({ url: '/pages/daily-checkin/index' });
    });
  },

  // 图片加载失败处理
  onImageError: function (e) {
    var index = e.currentTarget.dataset.index;
    var stories = this.data.filteredStories;
    if (index !== undefined && index < stories.length) {
      var patch = {};
      patch['filteredStories[' + index + ']._imageError'] = true;
      if (index < this.data.displayStories.length) {
        patch['displayStories[' + index + ']._imageError'] = true;
      }
      this.setData(patch);
      console.log('[首页] 故事图片加载失败:', index, stories[index].cover_image);
    }
  },

  // 去「更多故事」整页
  goToAllStories: function () {
    var that = this;
    if (this._navigatingMore) return;
    this._navigatingMore = true;
    wx.navigateTo({
      url: '/pages/all-stories/index',
      complete: function () {
        // 跳转完成后解锁（防止连续触发造成跳两次）
        setTimeout(function () { that._navigatingMore = false; }, 800);
      }
    });
  },

  // 下拉刷新（scroll-view 的 refresher）
  onRefresh: function () {
    var that = this;
    that.setData({ refresherTriggered: true });
    that.loadStories();
    that.loadUserPictureBooks();
    that.loadCheckinStatus();
    setTimeout(function () {
      that.setData({ refresherTriggered: false });
    }, 1200);
  },

  // 上拉触底：第一次到底只提示，再滑一下才跳转
  onReachBottom: function () {
    if (this._navigatingMore) return;
    if (!this._bottomArmed) {
      // 刚到最底：只显示提示，不跳转
      this._bottomArmed = true;
      if (!this.data.moreStoriesHint) this.setData({ moreStoriesHint: true });
    }
    // 已到底：等用户「再上拉」（touchmove 驱动上拉动效）松手后再跳转
  },

  // 滚动监听：离开底部后重新待命（再到底部需要再滑一下）
  onHomeScroll: function (e) {
    var top = (e.detail && e.detail.scrollTop) || 0;
    if (!this._bottomArmed) {
      this._lastScrollTop = top;
      return;
    }
    if (top < this._lastScrollTop - 30) {
      this._bottomArmed = false;
      this._bottomArmedAt = 0;
      this.setData({ moreStoriesHint: false, pullUpHeight: 0, pullUpRelease: false });
    }
    this._lastScrollTop = top;
  },

  // 触底后再上拉：仿「下拉刷新」的上拉动效（只有提示 + 箭头，没有 loading 动画）
  onHomeTouchStart: function (e) {
    if (!e.touches || !e.touches.length) return;
    this._touchStartY = e.touches[0].clientY;
    this._pullingUp = false;
  },

  onHomeTouchMove: function (e) {
    if (!this._bottomArmed || !e.touches || !e.touches.length) return;
    var dy = this._touchStartY - e.touches[0].clientY;
    if (dy <= 0) {
      if (this.data.pullUpHeight) this.setData({ pullUpHeight: 0, pullUpRelease: false });
      return;
    }
    var h = Math.min(60, dy * 0.5);
    this._pullingUp = true;
    this.setData({ pullUpHeight: Math.round(h), pullUpRelease: h >= 36 });
  },

  onHomeTouchEnd: function () {
    if (!this._pullingUp) return;
    var go = this.data.pullUpRelease;
    this._pullingUp = false;
    this.setData({ pullUpHeight: 0, pullUpRelease: false });
    if (go) {
      this._bottomArmed = false;
      this.goToAllStories();
    }
  },

  // 计算属性 - 卡片样式
  getSectionTitle: function () {
    var data = this.data;
    if (!data.selectedStoryType) {
      return '全部故事 (' + data.filteredStories.length + ')';
    }
    if (data.selectedStoryType === 'featured') {
      return '精选故事 (' + data.filteredStories.length + ')';
    }
    if (data.selectedStoryType === 'interactive') {
      return '互动故事 (' + data.filteredStories.length + ')';
    }
    return 'Q版形象故事 (' + data.filteredStories.length + ')';
  }
});
