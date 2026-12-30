/**
 * 每日签到
 * 云函数：daily-checkin（签到记录 + 连续天数 + 本周日历）
 */
const checkinService = require('../../utils/checkin-service.js');

const PARTICLE_COLORS = ['#FF8A65', '#FFC857', '#6FC7B3', '#7FB5F5', '#A78BFA', '#FF9EB5'];

Page({
  data: {
    loading: true,
    isLoggedIn: false,
    errorMessage: '',

    checkedToday: false,
    currentStreak: 0,
    longestStreak: 0,
    totalDays: 0,
    rewardLeaves: 2,
    week: [],

    checking: false,
    justChecked: false,
    showSuccess: false,
    streakBump: false,
    particles: []
  },

  onLoad() {
    this.loadStatus();
  },

  onShow() {
    if (!this.data.loading) {
      this.loadStatus();
    }
  },

  onUnload() {
    this.clearTimers();
  },

  clearTimers() {
    if (this._successTimer) {
      clearTimeout(this._successTimer);
      this._successTimer = null;
    }
    if (this._particleTimer) {
      clearTimeout(this._particleTimer);
      this._particleTimer = null;
    }
  },

  loadStatus() {
    const that = this;
    const userId = checkinService.getUserId();

    if (!userId) {
      that.setData({ loading: false, isLoggedIn: false });
      return;
    }

    that.setData({ isLoggedIn: true });

    checkinService.getCheckinStatus(userId).then(function(status) {
      that.applyStatus(status, false);
    }).catch(function(error) {
      console.warn('[每日签到] 获取签到状态失败:', error.message);
      that.setData({ loading: false, errorMessage: error.message || '签到状态加载失败' });
    });
  },

  applyStatus(status, justChecked) {
    const s = status || {};
    this.setData({
      loading: false,
      errorMessage: '',
      checkedToday: !!s.checkedToday,
      currentStreak: s.currentStreak || 0,
      longestStreak: s.longestStreak || 0,
      totalDays: s.totalDays || 0,
      rewardLeaves: s.rewardLeaves || 2,
      week: s.week || []
    });

    if (justChecked) {
      this.playSuccessEffects();
    }
  },

  handleCheckIn() {
    const that = this;

    if (that.data.checking) return;
    if (that.data.checkedToday) {
      wx.showToast({ title: '今天已经签到过啦，明天再来吧', icon: 'none' });
      return;
    }

    const userId = checkinService.getUserId();
    if (!userId) {
      that.handleGoLogin();
      return;
    }

    that.setData({ checking: true });

    checkinService.checkIn(userId).then(function(status) {
      that.setData({ checking: false });
      that.applyStatus(status, true);

      try {
        if (wx.vibrateShort) wx.vibrateShort({ type: 'medium' });
      } catch (e) {}
    }).catch(function(error) {
      that.setData({ checking: false });
      wx.showToast({ title: error.message || '签到失败，请稍后重试', icon: 'none' });
    });
  },

  /**
   * 签到成功动效：粒子彩带 + 成功卡片弹出 + 连续天数弹跳
   */
  playSuccessEffects() {
    const that = this;
    const particles = [];
    for (let i = 0; i < 24; i++) {
      particles.push({
        id: i,
        left: Math.round(Math.random() * 100),
        delay: Math.round(Math.random() * 320),
        duration: 1200 + Math.round(Math.random() * 900),
        color: PARTICLE_COLORS[i % PARTICLE_COLORS.length],
        size: 12 + Math.round(Math.random() * 16),
        round: i % 3 === 0
      });
    }

    this.clearTimers();
    this.setData({ justChecked: true, showSuccess: true, streakBump: true, particles: particles });

    this._successTimer = setTimeout(function() {
      that.setData({ showSuccess: false });
    }, 1700);

    this._particleTimer = setTimeout(function() {
      that.setData({ particles: [], streakBump: false });
    }, 2400);
  },

  handleGoLogin() {
    wx.navigateTo({ url: '/pages/login/index' });
  },

  handleBack() {
    const pages = getCurrentPages();
    if (pages && pages.length > 1) {
      wx.navigateBack({ delta: 1 });
    } else {
      wx.switchTab({ url: '/pages/home/index' });
    }
  }
});
