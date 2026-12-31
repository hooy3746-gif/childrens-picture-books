/**
 * 启动页 Splash
 * 品牌露脸 → 3 秒倒计时 → 自动进入首页（可点「跳过」）
 */
Page({
  data: {
    enter: false,
    countdown: 3
  },

  onLoad: function () {
    var that = this
    this._gone = false

    // 入场淡入
    this._enterTimer = setTimeout(function () {
      that.setData({ enter: true })
    }, 60)

    // 3 秒倒计时，每秒刷新一次；归零后自动进入首页
    this._cdTimer = setInterval(function () {
      var next = that.data.countdown - 1
      if (next <= 0) {
        that.setData({ countdown: 0 })
        that.goHome()
      } else {
        that.setData({ countdown: next })
      }
    }, 1000)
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
    if (this._cdTimer) {
      clearInterval(this._cdTimer)
      this._cdTimer = null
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
