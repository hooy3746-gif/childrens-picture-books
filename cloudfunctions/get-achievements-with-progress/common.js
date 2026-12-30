const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

const DEFAULT_PAGE_SIZE = 100
const IN_QUERY_CHUNK = 20

function generateId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function isPlainObject(value) {
  return Object.prototype.toString.call(value) === '[object Object]'
}

function cleanValue(value) {
  if (value === undefined) {
    return undefined
  }

  if (value instanceof Date) {
    return value.toISOString()
  }

  if (Array.isArray(value)) {
    return value.map(cleanValue).filter((item) => item !== undefined)
  }

  if (isPlainObject(value)) {
    const result = {}
    Object.entries(value).forEach(([key, itemValue]) => {
      const cleaned = cleanValue(itemValue)
      if (cleaned !== undefined) {
        result[key] = cleaned
      }
    })
    return result
  }

  if (typeof value === 'string') {
    return value.replace(/\r/g, '').trim()
  }

  return value
}

function cleanRecord(record) {
  const result = {}
  Object.entries(record || {}).forEach(([key, value]) => {
    const cleaned = cleanValue(value)
    if (cleaned !== undefined) {
      result[key] = cleaned
    }
  })
  return result
}

function uniqueNonEmpty(values) {
  return Array.from(new Set((values || []).filter(Boolean)))
}

function toTimestamp(value) {
  if (!value) {
    return 0
  }

  const timestamp = new Date(value).getTime()
  return Number.isFinite(timestamp) ? timestamp : 0
}

function sortRecords(records, field, sortOrder = 'asc') {
  const order = sortOrder === 'desc' ? -1 : 1

  return [...records].sort((left, right) => {
    const leftValue = left?.[field]
    const rightValue = right?.[field]
    const leftTimestamp = toTimestamp(leftValue)
    const rightTimestamp = toTimestamp(rightValue)

    if (leftTimestamp || rightTimestamp) {
      return (leftTimestamp - rightTimestamp) * order
    }

    const normalizedLeft = leftValue == null ? '' : String(leftValue)
    const normalizedRight = rightValue == null ? '' : String(rightValue)

    if (normalizedLeft === normalizedRight) {
      return 0
    }

    return normalizedLeft > normalizedRight ? order : -order
  })
}

async function queryAll(collectionName, where = {}, options = {}) {
  const pageSize = Math.min(options.pageSize || DEFAULT_PAGE_SIZE, DEFAULT_PAGE_SIZE)
  const records = []
  let skip = 0

  while (true) {
    let query = db.collection(collectionName)

    if (where && Object.keys(where).length > 0) {
      query = query.where(where)
    }

    const result = await query.skip(skip).limit(pageSize).get()
    const batch = Array.isArray(result.data) ? result.data : []
    records.push(...batch)

    if (batch.length < pageSize) {
      break
    }

    skip += batch.length
  }

  if (options.sortBy) {
    return sortRecords(records, options.sortBy, options.sortOrder)
  }

  return records
}

async function querySingle(collectionName, where = {}) {
  let query = db.collection(collectionName)

  if (where && Object.keys(where).length > 0) {
    query = query.where(where)
  }

  const result = await query.limit(1).get()
  return Array.isArray(result.data) && result.data.length > 0 ? result.data[0] : null
}

async function getRecordsByFieldValues(collectionName, field, values) {
  const normalizedValues = uniqueNonEmpty(values)
  if (normalizedValues.length === 0) {
    return []
  }

  const records = []

  for (let index = 0; index < normalizedValues.length; index += IN_QUERY_CHUNK) {
    const chunk = normalizedValues.slice(index, index + IN_QUERY_CHUNK)
    const result = await db
      .collection(collectionName)
      .where({
        [field]: _.in(chunk)
      })
      .get()

    if (Array.isArray(result.data)) {
      records.push(...result.data)
    }
  }

  return records
}

/**
 * 获取所有成就定义
 */
async function getAllAchievements() {
  try {
    const result = await db.collection('achievements').orderBy('created_at', 'asc').get()
    return result.data || []
  } catch (error) {
    console.error('[get-achievements-with-progress] 获取成就定义失败:', error)
    return []
  }
}

/**
 * 获取用户已解锁的成就
 */
async function getUserAchievements(userId) {
  try {
    const result = await db.collection('user_achievements').where({
      user_id: userId
    }).get()
    return result.data || []
  } catch (error) {
    console.error('[get-achievements-with-progress] 获取用户成就失败:', error)
    return []
  }
}

/**
 * 计算用户阅读统计数据
 */
async function getUserReadingStats(userId) {
  try {
    const readingHistory = await db.collection('reading_history').where({
      user_id: userId
    }).get()
    
    const history = readingHistory.data || []
    
    const totalStoriesRead = history.length
    const totalTimeRead = history.reduce((sum, h) => sum + (h.reading_duration || 0), 0)
    const completedCount = history.filter(h => h.completed).length
    
    return {
      totalStoriesRead,
      totalTimeRead,
      completedCount
    }
  } catch (error) {
    console.error('[get-achievements-with-progress] 获取阅读统计失败:', error)
    return {
      totalStoriesRead: 0,
      totalTimeRead: 0,
      completedCount: 0
    }
  }
}

/**
 * 计算用户收藏统计
 */
async function getUserFavoritesCount(userId) {
  try {
    const result = await db.collection('favorites').where({
      user_id: userId
    }).count()
    return result.total || 0
  } catch (error) {
    console.error('[get-achievements-with-progress] 获取收藏数量失败:', error)
    return 0
  }
}

/**
 * 获取用户故事选择统计
 */
async function getUserStoryChoicesCount(userId) {
  try {
    const result = await db.collection('user_story_choices').where({
      user_id: userId
    }).count()
    return result.total || 0
  } catch (error) {
    console.error('[get-achievements-with-progress] 获取故事选择数量失败:', error)
    return 0
  }
}

/**
 * 获取用户AI故事统计
 */
async function getUserAIStoriesCount(userId) {
  try {
    const result = await db.collection('ai_generated_stories').where({
      user_id: userId
    }).count()
    return result.total || 0
  } catch (error) {
    console.error('[get-achievements-with-progress] 获取AI故事数量失败:', error)
    return 0
  }
}

/**
 * 获取用户AI对话统计
 */
async function getUserAIConversationsCount(userId) {
  try {
    const result = await db.collection('ai_conversations').where({
      user_id: userId
    }).count()
    return result.total || 0
  } catch (error) {
    console.error('[get-achievements-with-progress] 获取AI对话数量失败:', error)
    return 0
  }
}

/**
 * 获取用户AI对话消息统计
 */
async function getUserAIMessagesCount(userId) {
  try {
    const conversations = await db.collection('ai_conversations').where({
      user_id: userId
    }).get()
    
    let totalMessages = 0
    for (const conv of conversations.data) {
      const messages = await db.collection('ai_messages').where({
        conversation_id: conv._id
      }).count()
      totalMessages += messages.total
    }
    
    return totalMessages
  } catch (error) {
    console.error('[get-achievements-with-progress] 获取AI消息数量失败:', error)
    return 0
  }
}

/**
 * 获取用户语音配置数量
 */
async function getUserVoiceProfilesCount(userId) {
  try {
    const result = await db.collection('voice_profiles').where({
      user_id: userId
    }).count()
    return result.total || 0
  } catch (error) {
    console.error('[get-achievements-with-progress] 获取语音配置数量失败:', error)
    return 0
  }
}

/**
 * 计算进度百分比
 */
function calculateProgress(current, target) {
  if (target === 0) return 100
  const progress = Math.min((current / target) * 100, 100)
  return Math.round(progress)
}

/**
 * 生成进度文本
 */
function generateProgressText(current, target, unit) {
  return `${current}/${target} ${unit}`
}

const actionHandlers = {
  async getAchievementsWithProgress(event) {
    const { userId } = event
    
    if (!userId) {
      return {
        success: false,
        error: '缺少用户ID',
        action: 'getAchievementsWithProgress'
      }
    }
    
    console.log('[get-achievements-with-progress] 开始处理用户:', userId)
    
    const allAchievements = await getAllAchievements()
    
    if (allAchievements.length === 0) {
      console.log('[get-achievements-with-progress] 没有成就定义，返回空列表')
      return {
        success: true,
        data: [],
        action: 'getAchievementsWithProgress'
      }
    }
    
    const userAchievements = await getUserAchievements(userId)
    const unlockedAchievementIds = new Set(userAchievements.map(ua => ua.achievement_id))
    
    const readingStats = await getUserReadingStats(userId)
    const favoritesCount = await getUserFavoritesCount(userId)
    const storyChoicesCount = await getUserStoryChoicesCount(userId)
    const aiStoriesCount = await getUserAIStoriesCount(userId)
    const aiConversationsCount = await getUserAIConversationsCount(userId)
    const aiMessagesCount = await getUserAIMessagesCount(userId)
    const voiceProfilesCount = await getUserVoiceProfilesCount(userId)
    
    const achievementsWithProgress = allAchievements.map(achievement => {
      const isUnlocked = unlockedAchievementIds.has(achievement.id)
      const userAchievement = userAchievements.find(ua => ua.achievement_id === achievement.id)
      
      let progress = 0
      let progressText = ''
      let currentValue = 0
      
      switch (achievement.requirement_type) {
        case 'reading_habit':
          currentValue = readingStats.totalStoriesRead
          progress = calculateProgress(currentValue, achievement.requirement_value)
          progressText = generateProgressText(currentValue, achievement.requirement_value, '本')
          break
          
        case 'reading_detail':
          currentValue = readingStats.totalTimeRead
          progress = calculateProgress(currentValue, achievement.requirement_value)
          progressText = generateProgressText(Math.round(currentValue / 60), Math.round(achievement.requirement_value / 60), '分钟')
          break
          
        case 'reading_advanced':
          currentValue = readingStats.completedCount
          progress = calculateProgress(currentValue, achievement.requirement_value)
          progressText = generateProgressText(currentValue, achievement.requirement_value, '本')
          break
          
        case 'interaction':
          currentValue = storyChoicesCount
          progress = calculateProgress(currentValue, achievement.requirement_value)
          progressText = generateProgressText(currentValue, achievement.requirement_value, '次')
          break
          
        case 'hardware':
          currentValue = voiceProfilesCount
          progress = calculateProgress(currentValue, achievement.requirement_value)
          progressText = generateProgressText(currentValue, achievement.requirement_value, '个')
          break
          
        case 'aigc_creation':
          currentValue = aiStoriesCount
          progress = calculateProgress(currentValue, achievement.requirement_value)
          progressText = generateProgressText(currentValue, achievement.requirement_value, '个')
          break
          
        case 'aigc_fun':
          currentValue = aiConversationsCount
          progress = calculateProgress(currentValue, achievement.requirement_value)
          progressText = generateProgressText(currentValue, achievement.requirement_value, '次')
          break
          
        case 'parent_child':
          currentValue = aiMessagesCount
          progress = calculateProgress(currentValue, achievement.requirement_value)
          progressText = generateProgressText(currentValue, achievement.requirement_value, '条')
          break
          
        case 'favorite':
          currentValue = favoritesCount
          progress = calculateProgress(currentValue, achievement.requirement_value)
          progressText = generateProgressText(currentValue, achievement.requirement_value, '个')
          break
          
        default:
          progress = isUnlocked ? 100 : 0
          progressText = isUnlocked ? '已完成' : '未开始'
          break
      }
      
      return {
        id: achievement.id,
        name: achievement.name,
        description: achievement.description,
        icon: achievement.icon,
        category: achievement.category || 'other',
        requirement_type: achievement.requirement_type,
        requirement_value: achievement.requirement_value,
        image_url: achievement.image_url || '',
        gray_image_url: achievement.gray_image_url || '',
        is_unlocked: isUnlocked,
        unlocked_at: userAchievement ? userAchievement.unlocked_at : null,
        progress: isUnlocked ? 100 : progress,
        progress_text: isUnlocked ? '已完成' : progressText
      }
    })
    
    achievementsWithProgress.sort((a, b) => {
      if (a.is_unlocked && !b.is_unlocked) return -1
      if (!a.is_unlocked && b.is_unlocked) return 1
      return b.progress - a.progress
    })
    
    console.log('[get-achievements-with-progress] 处理完成，返回', achievementsWithProgress.length, '个成就')
    
    return {
      success: true,
      data: achievementsWithProgress,
      action: 'getAchievementsWithProgress'
    }
  }
}

module.exports = {actionHandlers}
