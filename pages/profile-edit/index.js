/**
 * 编辑个人信息
 * 头像 / 昵称 / 性别 -> dbService.updateProfile 即时保存
 */
const dbService = require('../../utils/db-service.js');

Page({
  data: {
    avatarUrl: '',
    nickname: '',
    originalNickname: '',
    genders: ['男', '女', '其他'],
    selectedGender: 2,
    phone: ''
  },

  onLoad: function () {
    this.loadProfile();
  },

  loadProfile: function () {
    var that = this;
    var userId = wx.getStorageSync('userId');
    if (!userId) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }

    dbService.getProfile(userId, function (err, profile) {
      if (!profile) return;
      var genderValues = ['male', 'female', 'other'];
      var genderIndex = genderValues.indexOf(profile.gender || 'other');

      that.setData({
        avatarUrl: profile.avatarUrl || profile.avatar_url || '',
        nickname: profile.nickname || '',
        originalNickname: profile.nickname || '',
        phone: profile.phone || profile.email || '',
        selectedGender: genderIndex < 0 ? 2 : genderIndex
      });
    });
  },

  /* ---------------- 头像 ---------------- */
  onChooseAvatar: function (e) {
    var that = this;
    var tempAvatarUrl = e.detail.avatarUrl;
    if (!tempAvatarUrl) return;

    this.setData({ avatarUrl: tempAvatarUrl });

    var userId = wx.getStorageSync('userId');
    var cloudPath = 'avatars/' + userId + '/' + Date.now() + '.jpg';
    wx.showLoading({ title: '正在上传头像...', mask: true });

    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: tempAvatarUrl,
      success: function (uploadRes) {
        var permanentAvatarUrl = uploadRes.fileID;
        that.setData({ avatarUrl: permanentAvatarUrl });

        dbService.updateProfile(userId, { avatarUrl: permanentAvatarUrl }, function (err, success) {
          wx.hideLoading();
          if (success) {
            wx.showToast({ title: '头像已更新', icon: 'success' });
          } else {
            wx.showToast({ title: '头像保存失败', icon: 'none' });
          }
        });
      },
      fail: function () {
        wx.hideLoading();
        wx.showToast({ title: '头像上传失败', icon: 'none' });
      }
    });
  },

  /* ---------------- 昵称 ---------------- */
  onChooseNickname: function (e) {
    var newNickname = (e.detail.value || e.detail.nickName || '').trim();
    if (!newNickname) return;
    this.setData({ nickname: newNickname, originalNickname: newNickname });
    this.saveNickname(newNickname);
  },

  onNicknameBlur: function (e) {
    var value = (e.detail.value || '').trim();
    if (!value) {
      this.setData({ nickname: this.data.originalNickname });
      return;
    }
    if (value === this.data.originalNickname) return;
    this.setData({ nickname: value, originalNickname: value });
    this.saveNickname(value);
  },

  saveNickname: function (nickname) {
    var that = this;
    var userId = wx.getStorageSync('userId');
    wx.showLoading({ title: '正在更新昵称...', mask: true });

    dbService.updateProfile(userId, { nickname: nickname }, function (err, success) {
      wx.hideLoading();
      if (success) {
        wx.showToast({ title: '昵称已更新', icon: 'success' });
      } else {
        wx.showToast({ title: '昵称保存失败', icon: 'none' });
        that.setData({ nickname: that.data.originalNickname });
      }
    });
  },

  /* ---------------- 性别 ---------------- */
  handleGenderChange: function (e) {
    var index = parseInt(e.detail.value, 10);
    var values = ['male', 'female', 'other'];
    this.setData({ selectedGender: index });

    var userId = wx.getStorageSync('userId');
    wx.showLoading({ title: '正在更新性别...', mask: true });

    dbService.updateProfile(userId, { gender: values[index] }, function (err, success) {
      wx.hideLoading();
      if (success) {
        wx.showToast({ title: '性别已更新', icon: 'success' });
      } else {
        wx.showToast({ title: '更新失败', icon: 'none' });
      }
    });
  },

  handleDone: function () {
    wx.navigateBack({ delta: 1 });
  }
});
