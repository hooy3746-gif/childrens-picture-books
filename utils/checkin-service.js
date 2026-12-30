/**
 * 每日签到服务
 * 云函数：daily-checkin（记录签到、计算连续天数、返回本周签到日历）
 */

var CLOUD_FUNCTION_NAME = 'daily-checkin'

function getUserId() {
  try {
    return wx.getStorageSync('userId') || wx.getStorageSync('openid') || ''
  } catch (e) {
    return ''
  }
}

function callCheckinApi(action, userId) {
  return new Promise(function(resolve, reject) {
    if (!userId) {
      reject(new Error('请先登录后再签到'))
      return
    }

    wx.cloud.callFunction({
      name: CLOUD_FUNCTION_NAME,
      data: {
        action: action,
        userId: userId
      },
      success: function(res) {
        var body = (res && res.result) || {}
        if (body.success) {
          resolve(body.data || {})
        } else {
          reject(new Error(body.error || '签到服务异常'))
        }
      },
      fail: function(err) {
        reject(new Error((err && err.errMsg) || '签到服务调用失败'))
      }
    })
  })
}

/**
 * 获取签到状态
 * @param {string} userId
 * @returns {Promise<{checkedToday:boolean,currentStreak:number,longestStreak:number,totalDays:number,week:Array}>}
 */
function getCheckinStatus(userId) {
  return callCheckinApi('getStatus', userId || getUserId())
}

/**
 * 今日签到
 */
function checkIn(userId) {
  return callCheckinApi('checkIn', userId || getUserId())
}

module.exports = {
  getCheckinStatus: getCheckinStatus,
  checkIn: checkIn,
  getUserId: getUserId
}
