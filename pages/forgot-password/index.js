Page({
  data: {
    step: 'phone',
    phone: '',
    verifyCode: '',
    newPassword: '',
    confirmPassword: '',
    loading: false,
    countdown: 0,
    countdownTimer: null
  },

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
    if (this.data.countdown > 0) return;

    this.setData({ loading: true });
    var supabase = getApp().globalData.supabase;
    if (supabase) {
      supabase.auth.signInWithOtp({ phone: '+86' + this.data.phone })
        .then(function(result) {
          if (result.error) {
            wx.showToast({ title: '发送失败，请重试', icon: 'none' });
            that.setData({ loading: false });
            return;
          }
          wx.showToast({ title: '验证码已发送', icon: 'success' });
          that.setData({ step: 'verify', loading: false, countdown: 60 });
          var timer = setInterval(function() {
            var cd = that.data.countdown - 1;
            if (cd <= 0) { clearInterval(timer); that.setData({ countdown: 0 }); }
            else { that.setData({ countdown: cd }); }
          }, 1000);
          that.setData({ countdownTimer: timer });
        }).catch(function() {
          wx.showToast({ title: '发送失败，请重试', icon: 'none' });
          that.setData({ loading: false });
        });
    } else {
      wx.showToast({ title: '数据库未初始化', icon: 'none' });
      this.setData({ loading: false });
    }
  },

  handleVerifyAndReset: function() {
    var that = this;
    if (!this.data.verifyCode || !this.data.newPassword || !this.data.confirmPassword) {
      wx.showToast({ title: '请填写完整信息', icon: 'none' }); return;
    }
    if (this.data.newPassword.length < 6) {
      wx.showToast({ title: '密码至少6位', icon: 'none' }); return;
    }
    if (this.data.newPassword !== this.data.confirmPassword) {
      wx.showToast({ title: '两次密码不一致', icon: 'none' }); return;
    }
    this.setData({ loading: true });
    var supabase = getApp().globalData.supabase;
    if (supabase) {
      supabase.auth.verifyOtp({ phone: '+86' + this.data.phone, token: this.data.verifyCode, type: 'sms' })
        .then(function(result) {
          if (result.error) {
            wx.showToast({ title: '验证码错误或已过期', icon: 'none' });
            that.setData({ loading: false }); return;
          }
          supabase.auth.updateUser({ password: that.data.newPassword })
            .then(function(r) {
              if (r.error) { wx.showToast({ title: '重置失败，请重试', icon: 'none' }); that.setData({ loading: false }); return; }
              wx.showToast({ title: '密码已重置', icon: 'success' });
              setTimeout(function() { wx.navigateBack(); }, 1500);
            }).catch(function() { wx.showToast({ title: '重置失败，请重试', icon: 'none' }); that.setData({ loading: false }); });
        }).catch(function() { wx.showToast({ title: '重置失败，请重试', icon: 'none' }); that.setData({ loading: false }); });
    } else {
      wx.showToast({ title: '数据库未初始化', icon: 'none' });
      this.setData({ loading: false });
    }
  },

  handleGoBack: function() { wx.navigateBack(); },
  onPhoneInput: function(e) { this.setData({ phone: e.detail.value }); },
  onVerifyCodeInput: function(e) { this.setData({ verifyCode: e.detail.value }); },
  onNewPasswordInput: function(e) { this.setData({ newPassword: e.detail.value }); },
  onConfirmPasswordInput: function(e) { this.setData({ confirmPassword: e.detail.value }); },
  onUnload: function() { if (this.data.countdownTimer) clearInterval(this.data.countdownTimer); }
});
