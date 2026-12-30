/**
 * 灵犀绘梦 - 登录页
 * 基于UnionID的跨设备统一登录
 * 支持微信一键登录、退出登录、自动重试
 */

var app = getApp();
var dbService = require('../../utils/db-service.js');

Page({
  data: {
    loginLoading: false,
    retryCount: 0,
    maxRetries: 3
  },

  onLoad: function () {
    this.setData({ loginLoading: false, retryCount: 0 });
    wx.removeStorageSync('showUserInfoSetup');
    
    // 检查是否已登录
    this.checkLoginStatus();
  },

  onShow: function() {
    this.checkLoginStatus();
  },

  /**
   * 检查本地登录状态
   */
  checkLoginStatus: function() {
    var loginState = wx.getStorageSync('login_state');
    if (loginState && loginState.userId && loginState.openId) {
      // 检查是否过期（7天）
      var now = Date.now();
      if (loginState.expireTime && now < loginState.expireTime) {
        console.log('[登录] 本地登录状态有效，直接跳转');
        wx.switchTab({ url: '/pages/home/index' });
        return;
      }
      
      // 已过期，清理本地状态
      console.log('[登录] 本地登录状态已过期');
      this.clearLoginState();
    }
  },

  /**
   * 清理登录状态
   */
  clearLoginState: function() {
    wx.removeStorageSync('login_state');
    wx.removeStorageSync('openid');
    wx.removeStorageSync('userId');
    wx.removeStorageSync('unionId');
    wx.removeStorageSync('authToken');
    wx.removeStorageSync('cloudServerEnabled');
  },

  /**
   * 本地 Fallback 登录方案 - 当云函数不可用时使用
   * 不再保存用户头像和昵称到本地
   */
  handleLocalLogin: function() {
    var that = this;
    console.log('[登录] 使用本地 Fallback 登录方案');

    var existingLogin = wx.getStorageSync('login_state');
    var existingOpenId = wx.getStorageSync('openid');

    if (existingLogin && existingOpenId && !existingLogin.isLocal) {
      console.log('[登录] 发现本地已有正式登录记录，直接恢复');
      return {
        userId: existingLogin.userId,
        openId: existingLogin.openId,
        unionId: existingLogin.unionId
      };
    }

    var localOpenId = existingOpenId || 'local_' + Date.now() + '_' + Math.random().toString(36).substring(2, 10);
    var localUserId = existingLogin ? existingLogin.userId : 'user_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);
    var localUnionId = wx.getStorageSync('unionId') || null;

    var userData = {
      userId: localUserId,
      openId: localOpenId,
      unionId: localUnionId
    };

    var loginState = {
      userId: userData.userId,
      openId: userData.openId,
      unionId: userData.unionId,
      loginTime: Date.now(),
      expireTime: Date.now() + 7 * 24 * 60 * 60 * 1000,
      isLocal: true
    };
    wx.setStorageSync('login_state', loginState);
    wx.setStorageSync('openid', userData.openId);
    wx.setStorageSync('userId', userData.userId);
    wx.setStorageSync('authToken', 'local_' + userData.openId);
    wx.setStorageSync('cloudServerEnabled', true);

    console.log('[登录] 本地 Fallback 登录成功:', userData.userId);
    return userData;
  },

  /**
   * 微信一键登录 - 主入口
   */
  handleWechatLogin: function () {
    var that = this;
    if (that.data.loginLoading) return;

    that.setData({ loginLoading: true, retryCount: 0 });

    wx.login({
      success: function (loginRes) {
        console.log('[登录] 获取到 code:', loginRes.code ? loginRes.code.substring(0, 10) + '...' : 'none');
        
        if (!loginRes.code) {
          that.setData({ loginLoading: false });
          wx.showToast({ title: '获取登录凭证失败', icon: 'none', duration: 3000 });
          return;
        }

        that.tryCloudLogin(loginRes.code).then(function(success) {
          if (success) {
            that.completeLogin();
          } else {
            // 重试机制
            var retryCount = that.data.retryCount + 1;
            if (retryCount < that.data.maxRetries) {
              console.log('[登录] 第', retryCount, '次重试...');
              that.setData({ retryCount: retryCount });
              wx.showToast({ title: '正在重试 (' + retryCount + '/' + that.data.maxRetries + ')', icon: 'loading', duration: 2000 });
              setTimeout(function() {
                that.tryCloudLogin(loginRes.code).then(function(retrySuccess) {
                  if (retrySuccess) {
                    that.completeLogin();
                  } else {
                    that.fallbackToLocal(loginRes.code);
                  }
                });
              }, 2000);
            } else {
              that.fallbackToLocal(loginRes.code);
            }
          }
        }).catch(function(err) {
          console.error('[登录] 登录流程异常:', err);
          that.fallbackToLocal(loginRes.code);
        });
      },
      fail: function (err) {
        console.error('[登录] wx.login 失败:', err);
        that.setData({ loginLoading: false });
        wx.showToast({
          title: '获取登录凭证失败',
          icon: 'none',
          duration: 3000
        });
      }
    });
  },

  /**
   * 降级到本地登录
   */
  fallbackToLocal: function(code) {
    var that = this;
    try {
      that.handleLocalLogin();
      that.completeLogin();
    } catch (localErr) {
      console.error('[登录] 本地登录也失败:', localErr);
      that.setData({ loginLoading: false });
      wx.showToast({
        title: '登录失败，请检查网络后重试',
        icon: 'none',
        duration: 3000
      });
    }
  },

  /**
   * 尝试云函数登录
   */
  tryCloudLogin: function(code) {
    var that = this;
    return new Promise(function(resolve) {
      dbService.callCloudFunction('wechat-login', { 
        code: code,
        userInfo: null 
      }, 60000).then(function (res) {
        console.log('[登录] 云函数登录成功:', res.result);
        
        if (res.result && res.result.success && res.result.data) {
          var userData = res.result.data;
          
          var loginState = {
            userId: userData.userId,
            openId: userData.openId,
            unionId: userData.unionId || null,
            loginTime: Date.now(),
            expireTime: Date.now() + 7 * 24 * 60 * 60 * 1000,
            isLocal: false,
            loginTimeISO: userData.loginTime
          };
          wx.setStorageSync('login_state', loginState);
          
          if (userData.unionId) {
            wx.setStorageSync('unionId', userData.unionId);
          }
          if (userData.openId) {
            wx.setStorageSync('openid', userData.openId);
          }
          if (userData.userId) {
            wx.setStorageSync('userId', userData.userId);
          }
          wx.setStorageSync('authToken', 'wechat_' + (userData.unionId || userData.openId || userData.userId));
          wx.setStorageSync('cloudServerEnabled', true);
          
          console.log('[登录] 用户类型:', userData.isNewUser ? '新用户' : '老用户');
          resolve(true);
        } else {
          console.warn('[登录] 云函数返回格式异常');
          resolve(false);
        }
      }).catch(function (err) {
        console.error('[登录] 云函数调用失败:', err);
        resolve(false);
      });
    });
  },

  /**
   * 完成登录流程
   */
  completeLogin: function() {
    var that = this;
    that.setData({ loginLoading: false, retryCount: 0 });

    wx.showToast({
      title: '登录成功',
      icon: 'success',
      duration: 1500
    });

    setTimeout(function () {
      wx.switchTab({ url: '/pages/home/index' });
    }, 1500);
  },

  /**
   * 退出登录
   */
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
          that.clearLoginState();
          app.setUserInfo(null);
          
          wx.showToast({
            title: '已退出登录',
            icon: 'success',
            duration: 1500
          });
          
          setTimeout(function() {
            wx.reLaunch({ url: '/pages/login/index' });
          }, 1500);
        }
      }
    });
  },

  goToUserAgreement: function () {
    wx.navigateTo({ url: '/pages/user-agreement/index' });
  },

  goToPrivacyPolicy: function () {
    wx.navigateTo({ url: '/pages/privacy-policy/index' });
  }
});
