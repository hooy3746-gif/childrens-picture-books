/**
 * 启动页 Splash
 * 品牌露脸 → 自动进入首页（可点「跳过」）
 */
Page({
  data: {
    enter: false
  },

  onLoad: function () {
    var that = this
    this._gone = false

    // 入场淡入
    this._enterTimer = setTimeout(function () {
      that.setData({ enter: true })
    }, 60)

    // 约 2.2 秒后自动进入首页
    this._goTimer = setTimeout(function () {
      that.goHome()
    }, 2200)
  },

  onUnload: function () {
    this.clearTimers()
  },

  onHide: function () {
    this.clearTimers()
  },

  clearTimers: function () {
    if (this._enterTimer) {
      clearTimeout(this._enterTimer)
      this._enterTimer = null
    }
    if (this._goTimer) {
      clearTimeout(this._goTimer)
      this._goTimer = null
    }
  },

  goHome: function () {
    if (this._gone) return
    this._gone = true
    this.clearTimers()
    wx.switchTab({
      url: '/pages/home/index',
      fail: function () {
        wx.reLaunch({ url: '/pages/home/index' })
      }
    })
  },

  handleSkip: function () {
    this.goHome()
  }
})
