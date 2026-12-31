const dbService = require('../../utils/db-service.js');
const checkinService = require('../../utils/checkin-service.js');

Page({
  data: {
    loading: true,
    isGuest: true,
    avatarUrl: '',
    nickname: '',
    originalNickname: '',
    gender: 'other',
    phone: '',
    history: [],
    completedCount: 0,
    languages: ['中文', '英文', '双语'],
    selectedLanguage: 0,
    speeds: ['0.75x', '1.0x', '1.25x', '1.5x'],
    selectedSpeed: 1,
    genders: ['男', '女', '其他'],
    selectedGender: 2,
    osOptions: ['自动检测', 'Android', 'iOS', '其他'],
    selectedOS: 0,
    voiceStyles: ['温和', '活泼', '沉稳'],
    selectedVoiceStyle: 0,
    checkinStreak: 0, // 连续签到天数
    scrollTop: 0 // scroll-view 滚动位置
  },

  onLoad: function() { 
    this.checkLoginStatus(); 
  },
  
  onShow: function() { 
    // 每次 onShow 都检查登录状态（确保数据更新）
    // 滚动位置的恢复会在 loadData 中完成
    this.checkLoginStatus();
  },
  
  onHide: function() {
    // 页面隐藏时，保存滚动位置到本地存储
    console.log('[Profile] 页面隐藏，保存滚动位置:', this.data.scrollTop);
    wx.setStorageSync('profile_scroll_top', this.data.scrollTop);
  },
  
  onUnload: function() {
    // 页面卸载时，也保存一次
    wx.setStorageSync('profile_scroll_top', this.data.scrollTop);
  },
  
  // scroll-view 滚动时实时更新
  onScroll: function(e) {
    var scrollTop = e.detail.scrollTop;
    // 保存到 data（不频繁 setData，减少性能消耗）
    this.data.scrollTop = scrollTop;
  },
  
  // 恢复滚动位置
  restoreScrollPosition: function(targetScrollTop) {
    var that = this;
    console.log('[Profile] 开始恢复滚动位置到:', targetScrollTop);
    
    // 先设置为 0，强制 scroll-view 重置
    this.setData({ scrollTop: 0 });
    
    // 延迟一段时间，等页面完全渲染后再恢复
    setTimeout(function() {
      console.log('[Profile] 执行恢复，设置 scrollTop:', targetScrollTop);
      that.setData({ scrollTop: targetScrollTop });
      
      // 再次延迟，确保 scroll-view 响应
      setTimeout(function() {
        that.setData({ scrollTop: targetScrollTop });
      }, 50);
    }, 200);
  },

  checkLoginStatus: function() {
    var userId = wx.getStorageSync('userId');
    if (userId) {
      this.setData({ isGuest: false });
      this.loadData();
    } else {
      this.setData({ isGuest: true, loading: false });
    }
  },

  loadData: function() {
    var that = this;
    var userId = wx.getStorageSync('userId');
    if (!userId) { this.setData({ loading: false }); return; }
    
    // 先保存记忆的滚动位置
    var savedScrollTop = wx.getStorageSync('profile_scroll_top') || 0;
    
    this.setData({ loading: true });
    
    console.log('========================================');
    console.log('[Profile] 开始加载用户数据，userId:', userId);
    console.log('[Profile] 记忆的滚动位置:', savedScrollTop);
    console.log('========================================');
    
    // 不再从本地存储读取头像，直接从云数据库获取
    dbService.getProfile(userId, function(err, profile) {
      if (err) {
        console.error('[Profile] 获取用户信息失败:', err);
        wx.showToast({ title: '加载用户信息失败', icon: 'none', duration: 2000 });
      }
      if (profile) {
        console.log('[Profile] 获取到用户信息:', JSON.stringify(profile));
        
        // 修复字段名不匹配问题：云数据库使用 avatar_url，前端使用 avatarUrl
        var profileNickname = profile.nickname || '';
        var profileAvatarUrl = profile.avatarUrl || profile.avatar_url || ''; // 兼容两种字段名
        
        console.log('[Profile] 解析后的昵称:', profileNickname);
        console.log('[Profile] 解析后的头像:', profileAvatarUrl);
        
        that.setData({ 
          nickname: profileNickname, 
          originalNickname: profileNickname,
          gender: profile.gender || 'other', 
          phone: profile.phone || profile.email || '',
          avatarUrl: profileAvatarUrl
        });
        console.log('[Profile]  用户数据加载完成，已设置到页面');
      } else {
        console.log('[Profile]  用户信息不存在');
      }
      
      dbService.getReadingHistory(userId, function(err2, history) {
        if (err2) {
          console.error('[Profile] 获取阅读历史失败:', err2);
        }
        var completed = 0;
        if (history) {
          for (var i = 0; i < history.length; i++) {
            if (history[i].completed) completed++;
          }
        }
        that.setData({ history: history || [], completedCount: completed, loading: false });

        // 连续签到天数（数据概览条）
        checkinService.getCheckinStatus(userId).then(function(status) {
          that.setData({ checkinStreak: (status && status.currentStreak) || 0 });
        }).catch(function() {});
        console.log('[Profile]  页面数据加载完成');
        
        // 数据加载完成后，恢复滚动位置
        if (savedScrollTop > 0) {
          console.log('[Profile] 数据加载完成，准备恢复滚动位置:', savedScrollTop);
          that.restoreScrollPosition(savedScrollTop);
        }
      });
    });
  },

  onChooseAvatar: function(e) {
    var that = this;
    const tempAvatarUrl = e.detail.avatarUrl;
    console.log('========================================');
    console.log('[Profile] 用户选择新头像');
    console.log('[Profile] 临时头像 URL:', tempAvatarUrl);
    console.log('========================================');
    
    // 先显示临时头像
    this.setData({ avatarUrl: tempAvatarUrl });
    
    // 上传头像到云存储
    wx.showLoading({ title: '正在上传头像...', mask: true });
    
    // 生成云存储文件名
    var userId = wx.getStorageSync('userId');
    var timestamp = Date.now();
    var cloudPath = 'avatars/' + userId + '/' + timestamp + '.jpg';
    
    console.log('[Profile] 开始上传头像到云存储，路径:', cloudPath);
    
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: tempAvatarUrl,
      success: function(uploadRes) {
        console.log('[Profile]  头像上传云存储成功');
        console.log('[Profile] 云存储文件 ID:', uploadRes.fileID);
        
        // 获取文件临时链接（或者直接用 fileID）
        // 注意：云开发数据库可以直接保存 fileID，读取时会自动处理
        var permanentAvatarUrl = uploadRes.fileID;
        console.log('[Profile] 永久头像地址:', permanentAvatarUrl);
        
        // 先更新页面显示为永久地址
        that.setData({ avatarUrl: permanentAvatarUrl });
        
        // 保存到云数据库
        wx.showLoading({ title: '正在保存头像...', mask: true });
        dbService.updateProfile(userId, { avatarUrl: permanentAvatarUrl }, function(err, success) {
          wx.hideLoading();
          console.log('========================================');
          console.log('[Profile] 头像更新结果回调');
          console.log('[Profile] 错误:', err);
          console.log('[Profile] 成功:', success);
          console.log('========================================');
          if (success) {
            console.log('[Profile]  头像已成功保存到云数据库');
            wx.showToast({ title: '头像已更新', icon: 'success' });
          } else {
            console.error('[Profile]  头像保存到云数据库失败');
            console.error('[Profile] 失败原因:', err ? err.message || err : '未知错误');
            wx.showToast({ title: '头像保存失败：' + (err ? err.message || err : '未知错误'), icon: 'none', duration: 3000 });
          }
        });
      },
      fail: function(uploadErr) {
        wx.hideLoading();
        console.error('[Profile]  头像上传云存储失败:', uploadErr);
        wx.showToast({ title: '头像上传失败：' + (uploadErr.errMsg || '未知错误'), icon: 'none', duration: 3000 });
      }
    });
  },

  onChooseNickname: function(e) {
    var that = this;
    // 从微信原生输入框获取昵称
    const newNickname = e.detail.value || e.detail.nickName || '';
    
    console.log('========================================');
    console.log('[Profile] 用户选择微信昵称');
    console.log('[Profile] 新昵称:', newNickname);
    console.log('[Profile] 完整事件数据:', e);
    console.log('========================================');
    
    if (!newNickname) {
      console.log('[Profile]  用户未选择昵称');
      return;
    }
    
    console.log('[Profile] 开始保存到云数据库...');
    
    // 更新页面显示
    that.setData({ 
      nickname: newNickname,
      originalNickname: newNickname
    });
    
    // 保存到云数据库
    var userId = wx.getStorageSync('userId');
    wx.showLoading({ title: '正在更新昵称...', mask: true });
    dbService.updateProfile(userId, { nickname: newNickname }, function(err, success) {
      wx.hideLoading();
      console.log('========================================');
      console.log('[Profile] 昵称更新结果回调');
      console.log('[Profile] 错误:', err);
      console.log('[Profile] 成功:', success);
      console.log('========================================');
      if (success) {
        console.log('[Profile]  昵称已成功保存到云数据库');
        wx.showToast({ title: '昵称已更新', icon: 'success' });
      } else {
        console.error('[Profile]  昵称保存到云数据库失败');
        console.error('[Profile] 失败原因:', err ? err.message || err : '未知错误');
        wx.showToast({ title: '昵称保存失败：' + (err ? err.message || err : '未知错误'), icon: 'none', duration: 3000 });
      }
    });
  },

  onNicknameBlur: function(e) {
    var that = this;
    const newNickname = e.detail.value;
    const trimmedNickname = newNickname ? newNickname.trim() : '';
    const originalNickname = this.data.originalNickname ? this.data.originalNickname.trim() : '';
    
    console.log('========================================');
    console.log('[Profile] 昵称失焦检查');
    console.log('[Profile] 原始昵称:', originalNickname);
    console.log('[Profile] 新昵称:', trimmedNickname);
    console.log('========================================');
    
    if (!trimmedNickname) {
      console.log('[Profile]  昵称为空，不保存');
      if (originalNickname) {
        this.setData({ nickname: originalNickname });
      }
      return;
    }
    
    if (trimmedNickname === originalNickname) {
      console.log('[Profile]  昵称未变化，不保存');
      this.setData({ nickname: originalNickname });
      return;
    }
    
    console.log('[Profile]  昵称有变化，开始保存到云数据库');
    this.setData({ 
      nickname: trimmedNickname,
      originalNickname: trimmedNickname 
    });
    
    var userId = wx.getStorageSync('userId');
    console.log('[Profile] 当前用户 ID:', userId);
    console.log('[Profile] 准备更新昵称:', trimmedNickname);
    wx.showLoading({ title: '正在更新昵称...', mask: true });
    dbService.updateProfile(userId, { nickname: trimmedNickname }, function(err, success) {
      wx.hideLoading();
      console.log('========================================');
      console.log('[Profile] 昵称更新结果回调');
      console.log('[Profile] 错误:', err);
      console.log('[Profile] 成功:', success);
      console.log('========================================');
      if (success) {
        console.log('[Profile]  昵称已成功保存到云数据库');
        wx.showToast({ title: '昵称已更新', icon: 'success' });
      } else {
        console.error('[Profile]  昵称保存到云数据库失败');
        console.error('[Profile] 失败原因:', err ? err.message || err : '未知错误');
        console.error('[Profile] 回滚到原始昵称:', originalNickname);
        wx.showToast({ title: '昵称保存失败：' + (err ? err.message || err : '未知错误'), icon: 'none', duration: 3000 });
        that.setData({ nickname: originalNickname, originalNickname: originalNickname });
      }
    });
  },

  handleGenderChange: function(e) {
    var that = this;
    var index = parseInt(e.detail.value);
    var values = ['male', 'female', 'other'];
    var selectedGender = values[index];
    
    console.log('========================================');
    console.log('[Profile] 性别变更');
    console.log('[Profile] 选择索引:', index);
    console.log('[Profile] 新性别:', selectedGender);
    console.log('========================================');
    
    that.setData({ selectedGender: index });
    var userId = wx.getStorageSync('userId');
    console.log('[Profile] 当前用户 ID:', userId);
    console.log('[Profile] 开始保存到云数据库...');
    wx.showLoading({ title: '正在更新性别...', mask: true });
    dbService.updateProfile(userId, { gender: selectedGender }, function(err, success) {
      wx.hideLoading();
      console.log('========================================');
      console.log('[Profile] 性别更新结果回调');
      console.log('[Profile] 错误:', err);
      console.log('[Profile] 成功:', success);
      console.log('========================================');
      if (success) { 
        console.log('[Profile]  性别已成功保存到云数据库');
        wx.showToast({ title: '性别已更新', icon: 'success' }); 
      } else { 
        console.error('[Profile]  性别保存到云数据库失败');
        console.error('[Profile] 失败原因:', err ? err.message || err : '未知错误');
        wx.showToast({ title: '更新失败：' + (err ? err.message || err : '未知错误'), icon: 'none', duration: 3000 }); 
      }
    });
  },

  handleLanguageChange: function(e) { this.setData({ selectedLanguage: parseInt(e.detail.value) }); wx.showToast({ title: '语言偏好已更新', icon: 'success' }); },
  handleSpeedChange: function(e) { this.setData({ selectedSpeed: parseInt(e.detail.value) }); wx.showToast({ title: '播放速度已更新', icon: 'success' }); },
  handleOSChange: function(e) { this.setData({ selectedOS: parseInt(e.detail.value) }); wx.showToast({ title: '系统设置已更新', icon: 'success' }); },
  handleVoiceStyleChange: function(e) { this.setData({ selectedVoiceStyle: parseInt(e.detail.value) }); wx.showToast({ title: '语音风格已更新', icon: 'success' }); },

  handleGoLogin: function() { wx.navigateTo({ url: '/pages/login/index' }); },
  handleLogout: function() {
    var that = this;
    wx.showModal({
      title: '退出登录',
      content: '确定要退出当前账号吗？退出后需要重新登录才能使用小程序功能。',
      confirmText: '确定',
      cancelText: '取消',
      confirmColor: '#ef4444',
      success: function(res) {
        if (res.confirm) {
          wx.removeStorageSync('login_state');
          wx.removeStorageSync('userId');
          wx.removeStorageSync('openid');
          wx.removeStorageSync('unionId');
          wx.removeStorageSync('authToken');
          wx.removeStorageSync('cloudServerEnabled');
          
          var app = getApp();
          if (app.setUserInfo) {
            app.setUserInfo(null);
          }
          
          wx.showToast({ title: '已退出登录', icon: 'success', duration: 1500 });
          setTimeout(function() { wx.reLaunch({ url: '/pages/login/index' }); }, 1500);
        }
      }
    });
  },

  handleViewReport: function() { wx.navigateTo({ url: '/pages/reading-report/index' }); },
  handleViewAchievements: function() { wx.navigateTo({ url: '/pages/achievements/index' }); },
  handleMyPictureBooks: function() { wx.navigateTo({ url: '/pages/my-picture-books/index' }); },
  handleEcoAchievements: function() { wx.navigateTo({ url: '/pages/eco-achievements/index' }); },
  handlePrivacyPolicy: function() { wx.navigateTo({ url: '/pages/privacy-policy/index' }); },
  handleUserAgreement: function() { wx.navigateTo({ url: '/pages/user-agreement/index' }); },

  // 头像横条 -> 编辑个人信息
  handleEditProfile: function() { wx.navigateTo({ url: '/pages/profile-edit/index' }); },
  // 金刚区
  handleDailyCheckin: function() { wx.navigateTo({ url: '/pages/daily-checkin/index' }); },
  handleFavorites: function() { wx.navigateTo({ url: '/pages/favorites/index' }); },
  handleParentCenter: function() { wx.switchTab({ url: '/pages/parent-center/index' }); },
  handleFeedback: function() { wx.navigateTo({ url: '/pages/feedback/index' }); },
  handleReadingData: function() { wx.navigateTo({ url: '/pages/reading-data/index' }); }
});
