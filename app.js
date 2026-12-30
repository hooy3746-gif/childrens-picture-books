/**
 * 灵犀绘梦 - AI陪伴，绘出童年梦想
 * 微信原生小程序入口文件
 */

App({
  globalData: {
    userInfo: null,
    isLoggedIn: false,
    cloudInitialized: false,
    doubaoConfigChecked: false
  },

  onLaunch: function () {
    console.log('=== 灵犀绘梦 应用启动 ===');

    // 兜底初始化运行时日志文件，避免部分基础库报 no such file
    this.ensureRuntimeLogFiles();

    // 初始化微信云开发
    this.initWechatCloud();

    // 检查 AI 配置
    this.checkDoubaoConfig();

    // 自动登录
    this.autoLogin();
  },

  onShow: function () {
    console.log('App onShow');
  },

  onHide: function () {
    console.log('App onHide');
  },

  onError: function (msg) {
    console.error('App error:', msg);
    // 超时错误静默处理，避免影响用户体验
    if (msg && msg.indexOf('timeout') !== -1) {
      console.warn('[全局] 检测到超时错误，已自动处理');
      return;
    }
  },

  // 初始化运行时日志目录与文件
  ensureRuntimeLogFiles: function () {
    try {
      if (!wx.getFileSystemManager || !wx.env || !wx.env.USER_DATA_PATH) {
        return;
      }

      var fs = wx.getFileSystemManager();
      var basePath = wx.env.USER_DATA_PATH;
      var filePaths = [
        basePath + '/miniprogramLog/log3',
        basePath + '/sdk/better_log_persist.log'
      ];

      for (var i = 0; i < filePaths.length; i++) {
        this.ensureFileExists(fs, filePaths[i]);
      }
    } catch (error) {
      console.warn('[全局] 初始化日志文件失败:', error);
    }
  },

  // 确保指定文件存在，不存在则自动创建
  ensureFileExists: function (fs, filePath) {
    var that = this;
    var dirPath = that.getParentDir(filePath);

    var createFileIfMissing = function () {
      fs.access({
        path: filePath,
        success: function () {},
        fail: function () {
          fs.writeFile({
            filePath: filePath,
            data: '',
            encoding: 'utf8',
            success: function () {},
            fail: function (err) {
              console.warn('[全局] 创建日志文件失败:', filePath, err);
            }
          });
        }
      });
    };

    fs.mkdir({
      dirPath: dirPath,
      recursive: true,
      success: function () {
        createFileIfMissing();
      },
      fail: function (err) {
        if (err && err.errMsg && err.errMsg.indexOf('file already exists') > -1) {
          createFileIfMissing();
          return;
        }
        console.warn('[全局] 创建日志目录失败:', dirPath, err);
      }
    });
  },

  // 获取父级目录路径
  getParentDir: function (filePath) {
    var index = filePath.lastIndexOf('/');
    if (index < 0) {
      return filePath;
    }
    return filePath.substring(0, index);
  },

  // 初始化微信云开发
  initWechatCloud: function () {
    try {
      if (wx.cloud) {
        wx.cloud.init({
          env: wx.cloud.DYNAMIC_CURRENT_ENV,
          traceUser: true
        });
        this.globalData.cloudInitialized = true;
        console.log('✅ 云开发初始化完成');
      } else {
        console.error('❌ 当前基础库版本过低，不支持云开发');
      }
    } catch (error) {
      console.error('❌ 云开发初始化失败:', error);
    }
  },

  // 检查 AI 配置
  checkDoubaoConfig: function () {
    const API_KEY = ''; // API Key 已迁移至云函数环境变量管理，请勿在客户端代码中硬编码密钥

    if (API_KEY) {
      const keyPrefix = API_KEY.substring(0, 15);
      const keySuffix = API_KEY.substring(API_KEY.length - 4);
      console.log('[配置] 当前API密钥: ' + keyPrefix + '...' + keySuffix);
      console.log('[配置] 密钥长度: ' + API_KEY.length);
      this.globalData.doubaoConfigChecked = true;
    } else {
      console.error('[配置] API_KEY 未设置');
    }
  },

  // 自动登录
  autoLogin: function () {
    try {
      var loginState = wx.getStorageSync('login_state');
      var token = wx.getStorageSync('authToken');
      
      var hasValidLogin = false;
      if (loginState && loginState.userId && loginState.expireTime && Date.now() < loginState.expireTime) {
        hasValidLogin = true;
        this.globalData.isLoggedIn = true;
        console.log('✅ 自动登录成功（基于 login_state）');
      } else if (token) {
        var userId = wx.getStorageSync('userId');
        var openId = wx.getStorageSync('openid');
        if (userId || openId) {
          hasValidLogin = true;
          this.globalData.isLoggedIn = true;
          console.log('✅ 自动登录成功（基于 token）');
        }
      }
      
      if (!hasValidLogin) {
        console.log('⚠️ 需要用户登录');
      }
    } catch (error) {
      console.error('❌ 自动登录失败:', error);
    }
  },

  // 获取全局用户信息
  getUserInfo: function () {
    return this.globalData.userInfo;
  },

  // 设置用户信息 - 不再持久化到本地存储
  setUserInfo: function (userInfo) {
    this.globalData.userInfo = userInfo;
    this.globalData.isLoggedIn = true;
  },

  // 清除用户信息（登出）
  clearUserInfo: function () {
    this.globalData.userInfo = null;
    this.globalData.isLoggedIn = false;
    wx.removeStorageSync('authToken');
  }
});
