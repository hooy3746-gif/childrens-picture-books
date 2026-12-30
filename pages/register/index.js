Page({
  data: {
    step: 'info',
    phone: '',
    verifyCode: '',
    password: '',
    confirmPassword: '',
    nickname: '',
    loading: false,
    countdown: 0,
    countdownTimer: null
  },

  // 发送验证码
  handleSendCode: function() {
    var that = this;
    if (!this.data.phone) {
      wx.showToast({ title: '请输入手机号', icon: 'none' });
      return;
    }
    var phoneRegex = /^1[3-9]\d{9}$/;
    if (!phoneRegex.test(this.data.phone)) {
      wx.showToast({ title: '请输入正确的手机号', icon: 'none' });
      return;
    }
    if (!this.data.password || !this.data.confirmPassword) {
      wx.showToast({ title: '请填写密码', icon: 'none' });
      return;
    }
    if (this.data.password.length < 6) {
      wx.showToast({ title: '密码至少6位', icon: 'none' });
      return;
    }
    if (this.data.password !== this.data.confirmPassword) {
      wx.showToast({ title: '两次密码不一致', icon: 'none' });
      return;
    }
    if (this.data.countdown > 0) {
      return;
    }

    this.setData({ loading: true });

    var supabase = getApp().globalData.supabase;
    if (supabase) {
      supabase.auth.signInWithOtp({
        phone: '+86' + this.data.phone
      }).then(function(result) {
        if (result.error) {
          console.error('发送验证码失败:', result.error);
          wx.showToast({ title: '发送失败，请重试', icon: 'none' });
          that.setData({ loading: false });
          return;
        }
        wx.showToast({ title: '验证码已发送', icon: 'success' });
        that.setData({ step: 'verify', loading: false });
        // 开始倒计时
        that.setData({ countdown: 60 });
        var timer = setInterval(function() {
          var cd = that.data.countdown - 1;
          if (cd <= 0) {
            clearInterval(timer);
            that.setData({ countdown: 0 });
          } else {
            that.setData({ countdown: cd });
          }
        }, 1000);
        that.setData({ countdownTimer: timer });
      }).catch(function(error) {
        console.error('发送验证码异常:', error);
        wx.showToast({ title: '发送失败，请重试', icon: 'none' });
        that.setData({ loading: false });
      });
    } else {
      wx.showToast({ title: '数据库未初始化', icon: 'none' });
      this.setData({ loading: false });
    }
  },

  // 验证验证码并注册
  handleRegister: function() {
    var that = this;
    if (!this.data.verifyCode) {
      wx.showToast({ title: '请输入验证码', icon: 'none' });
      return;
    }
    this.setData({ loading: true });

    var supabase = getApp().globalData.supabase;
    if (supabase) {
      supabase.auth.verifyOtp({
        phone: '+86' + this.data.phone,
        token: this.data.verifyCode,
        type: 'sms'
      }).then(function(result) {
        if (result.error) {
          console.error('验证失败:', result.error);
          wx.showToast({ title: '验证码错误或已过期', icon: 'none' });
          that.setData({ loading: false });
          return;
        }
        if (result.data && result.data.user) {
          supabase.auth.updateUser({
            password: that.data.password,
            data: { nickname: that.data.nickname || '新用户' }
          }).then(function(updateResult) {
            if (updateResult.error) {
              console.error('设置密码失败:', updateResult.error);
              wx.showToast({ title: '注册失败，请重试', icon: 'none' });
              that.setData({ loading: false });
              return;
            }
            wx.showToast({ title: '注册成功', icon: 'success' });
            setTimeout(function() {
              wx.navigateBack();
            }, 1500);
          }).catch(function(err) {
            console.error('设置密码异常:', err);
            wx.showToast({ title: '注册失败，请重试', icon: 'none' });
            that.setData({ loading: false });
          });
        }
      }).catch(function(error) {
        console.error('注册异常:', error);
        wx.showToast({ title: '注册失败，请重试', icon: 'none' });
        that.setData({ loading: false });
      });
    } else {
      wx.showToast({ title: '数据库未初始化', icon: 'none' });
      this.setData({ loading: false });
    }
  },

  handleGoBack: function() {
    wx.navigateBack();
  },

  onPhoneInput: function(e) {
    this.setData({ phone: e.detail.value });
  },

  onVerifyCodeInput: function(e) {
    this.setData({ verifyCode: e.detail.value });
  },

  onPasswordInput: function(e) {
    this.setData({ password: e.detail.value });
  },

  onConfirmPasswordInput: function(e) {
    this.setData({ confirmPassword: e.detail.value });
  },

  onNicknameInput: function(e) {
    this.setData({ nickname: e.detail.value });
  },

  onUnload: function() {
    if (this.data.countdownTimer) {
      clearInterval(this.data.countdownTimer);
    }
  }
});
