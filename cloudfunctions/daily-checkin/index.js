/**
 * 每日签到云函数
 *
 * action:
 *   - getStatus : 获取签到状态（本周日历、连续天数、今日是否已签）
 *   - checkIn   : 今日签到（幂等：同一天重复签到不会重复计数）
 *
 * 入参：{ action, userId }
 * 集合：daily_checkins  { id, user_id, checkin_date, streak, created_at }
 */

const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const COLLECTION = 'daily_checkins'
const REWARD_LEAVES = 2
const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']

function pad2(value) {
  return value < 10 ? '0' + value : '' + value
}

/**
 * 以中国标准时间（UTC+8）计算日期字符串 YYYY-MM-DD
 */
function toChinaDateString(date) {
  const source = date instanceof Date ? date : new Date()
  const chinaTime = new Date(source.getTime() + 8 * 60 * 60 * 1000)
  return chinaTime.getUTCFullYear() + '-' + pad2(chinaTime.getUTCMonth() + 1) + '-' + pad2(chinaTime.getUTCDate())
}

function parseDateString(dateString) {
  const parts = String(dateString).split('-').map(Number)
  return new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, parts[2] || 1))
}

function addDays(dateString, days) {
  const date = parseDateString(dateString)
  date.setUTCDate(date.getUTCDate() + days)
  return date.getUTCFullYear() + '-' + pad2(date.getUTCMonth() + 1) + '-' + pad2(date.getUTCDate())
}

function buildId(prefix) {
  return prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)
}

async function ensureCollection() {
  try {
    if (typeof db.createCollection === 'function') {
      await db.createCollection(COLLECTION)
    }
  } catch (error) {
    // 集合已存在时会抛错，忽略即可
  }
}

async function getDateSet(userId) {
  const dateSet = new Set()

  try {
    const res = await db
      .collection(COLLECTION)
      .where({ user_id: userId })
      .field({ checkin_date: true })
      .limit(1000)
      .get()
    const list = (res && res.data) || []
    list.forEach((item) => {
      if (item && item.checkin_date) {
        dateSet.add(item.checkin_date)
      }
    })
  } catch (error) {
    console.warn('[daily-checkin] 读取签到记录失败:', error && error.message ? error.message : error)
  }

  return dateSet
}

function computeStreaks(dateSet, today) {
  let currentStreak = 0
  let cursor = dateSet.has(today) ? today : addDays(today, -1)

  while (dateSet.has(cursor)) {
    currentStreak++
    cursor = addDays(cursor, -1)
  }

  const dates = Array.from(dateSet).sort()
  let longestStreak = 0
  let run = 0
  let prev = ''

  dates.forEach((date) => {
    if (prev && addDays(prev, 1) === date) {
      run++
    } else {
      run = 1
    }
    if (run > longestStreak) longestStreak = run
    prev = date
  })

  return {
    currentStreak: currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak)
  }
}

/**
 * 本周（周一到周日）签到日历
 */
function buildWeek(dateSet, today) {
  const todayDate = parseDateString(today)
  const weekdayIndex = (todayDate.getUTCDay() + 6) % 7 // 周一 = 0
  const monday = addDays(today, -weekdayIndex)
  const week = []

  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i)
    week.push({
      date: date,
      weekday: WEEKDAY_LABELS[i],
      day: Number(date.split('-')[2]),
      checked: dateSet.has(date),
      isToday: date === today,
      isFuture: date > today
    })
  }

  return week
}

function buildStatus(dateSet, today) {
  const streaks = computeStreaks(dateSet, today)

  return {
    checkedToday: dateSet.has(today),
    currentStreak: streaks.currentStreak,
    longestStreak: streaks.longestStreak,
    totalDays: dateSet.size,
    today: today,
    week: buildWeek(dateSet, today),
    rewardLeaves: REWARD_LEAVES
  }
}

async function getStatus(userId) {
  const today = toChinaDateString()
  const dateSet = await getDateSet(userId)
  return {
    success: true,
    data: buildStatus(dateSet, today)
  }
}

async function checkIn(userId) {
  const today = toChinaDateString()
  const dateSet = await getDateSet(userId)

  if (dateSet.has(today)) {
    // 幂等：今天已经签过到，直接返回当前状态
    const status = buildStatus(dateSet, today)
    status.justChecked = false
    status.alreadyChecked = true
    return {
      success: true,
      data: status
    }
  }

  // 先计算签到后的连续天数（含今天）
  const nextSet = new Set(dateSet)
  nextSet.add(today)
  const streaks = computeStreaks(nextSet, today)

  try {
    await ensureCollection()
    await db.collection(COLLECTION).add({
      data: {
        id: buildId('checkin'),
        user_id: userId,
        checkin_date: today,
        streak: streaks.currentStreak,
        created_at: db.serverDate()
      }
    })
  } catch (error) {
    return {
      success: false,
      error: (error && error.message) || '签到失败，请稍后重试'
    }
  }

  const status = buildStatus(nextSet, today)
  status.justChecked = true
  status.alreadyChecked = false
  return {
    success: true,
    data: status
  }
}

exports.main = async (event = {}) => {
  const action = event.action || 'getStatus'
  const userId = event.userId || event.user_id

  if (!userId) {
    return {
      success: false,
      error: '缺少 userId'
    }
  }

  try {
    if (action === 'checkIn') {
      return await checkIn(userId)
    }

    if (action === 'getStatus') {
      return await getStatus(userId)
    }

    return {
      success: false,
      error: '不支持的 action: ' + action
    }
  } catch (error) {
    console.error('[daily-checkin] 执行失败:', error)
    return {
      success: false,
      error: (error && error.message) || '签到服务异常'
    }
  }
}
