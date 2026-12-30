const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

const CLOUD_FUNCTION_NAME = 'ai-conversation-db'
const ALLOWED_ACTIONS = new Set([
  'createAIConversation',
  'getUserConversations',
  'getConversation',
  'addAIMessage',
  'getConversationMessages',
  'deleteConversation'
])

const DEFAULT_PAGE_SIZE = 100
const IN_QUERY_CHUNK = 20

// 确保数据库集合存在
async function ensureCollectionExists(collectionName) {
  try {
    await db.collection(collectionName).limit(1).get()
  } catch (error) {
    if (error.errCode === -502005 || (error.err && error.err.code === 'DATABASE_COLLECTION_NOT_EXIST')) {
      console.log(`[自动创建集合] ${collectionName}`)
      try {
        await db.createCollection(collectionName)
        console.log(`[集合创建成功] ${collectionName}`)
      } catch (createError) {
        console.error(`[集合创建失败] ${collectionName}:`, createError)
      }
    } else {
      throw error
    }
  }
}

const ECO_ACHIEVEMENT_DEFINITIONS = [
  {
    key: 'eco_seed',
    requirement: 1,
    achievement_name: '环保小树苗',
    icon: '/assets/icons/1f331.png',
    description: '完成第一次环保阅读'
  },
  {
    key: 'eco_guard',
    requirement: 10,
    achievement_name: '环保小卫士',
    icon: '/assets/icons/1f33f.png',
    description: '累计节约 10 张纸'
  },
  {
    key: 'eco_reader',
    requirement: 50,
    achievement_name: '绿色阅读达人',
    icon: '/assets/icons/1f333.png',
    description: '累计节约 50 张纸'
  },
  {
    key: 'eco_hero',
    requirement: 100,
    achievement_name: '地球守护者',
    icon: '',
    description: '累计节约 100 张纸'
  }
]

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

function toChinaDateString(input) {
  const date = input ? new Date(input) : new Date()
  const chinaTime = new Date(date.getTime() + 8 * 60 * 60 * 1000)
  return chinaTime.toISOString().slice(0, 10)
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function buildDefaultEcoStats() {
  return {
    todayPaperSaved: 0,
    weeklyPaperSaved: 0,
    totalPaperSaved: 0,
    totalLeaves: 0,
    totalTrees: 0,
    totalBooksCompleted: 0,
    currentStreak: 0,
    longestStreak: 0
  }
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

async function addOne(collectionName, data) {
  const cleaned = cleanRecord(data)
  await db.collection(collectionName).add({
    data: cleaned
  })
  return cleaned
}

async function addMany(collectionName, items) {
  const created = []
  for (const item of items) {
    created.push(await addOne(collectionName, item))
  }
  return created
}

async function updateWhere(collectionName, where, data) {
  if (!where || Object.keys(where).length === 0) {
    throw new Error(`更新 ${collectionName} 时缺少筛选条件`)
  }

  const result = await db.collection(collectionName).where(where).update({
    data: cleanRecord(data)
  })

  return result?.stats?.updated || 0
}

async function removeWhere(collectionName, where) {
  if (!where || Object.keys(where).length === 0) {
    throw new Error(`删除 ${collectionName} 时缺少筛选条件`)
  }

  const result = await db.collection(collectionName).where(where).remove()
  return result?.stats?.removed || 0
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

function isInDateRange(value, startTimestamp, endTimestamp) {
  const timestamp = toTimestamp(value)
  return timestamp >= startTimestamp && timestamp <= endTimestamp
}

function filterByDateRange(records, fields, startTimestamp, endTimestamp) {
  return (records || []).filter((record) =>
    fields.some((field) => isInDateRange(record?.[field], startTimestamp, endTimestamp))
  )
}

function countCompletedStories(readingHistory) {
  return (readingHistory || []).filter((record) => {
    if (record?.completed === true) {
      return true
    }

    if (typeof record?.progress === 'number' && record.progress >= 100) {
      return true
    }

    if (
      typeof record?.current_page === 'number' &&
      typeof record?.total_pages === 'number' &&
      record.total_pages > 0 &&
      record.current_page >= record.total_pages
    ) {
      return true
    }

    return false
  }).length
}

function computeStreakStats(dateValues) {
  const uniqueDates = uniqueNonEmpty(dateValues).sort()

  if (uniqueDates.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0
    }
  }

  let longestStreak = 0
  let runningLongest = 0
  let previousDate = null

  uniqueDates.forEach((currentDate) => {
    if (previousDate && addDays(previousDate, 1) === currentDate) {
      runningLongest += 1
    } else {
      runningLongest = 1
    }

    if (runningLongest > longestStreak) {
      longestStreak = runningLongest
    }

    previousDate = currentDate
  })

  const latestDate = uniqueDates[uniqueDates.length - 1]
  const today = toChinaDateString()
  const yesterday = addDays(today, -1)
  let currentStreak = 0

  if (latestDate === today || latestDate === yesterday) {
    const dateSet = new Set(uniqueDates)
    let cursor = latestDate

    while (dateSet.has(cursor)) {
      currentStreak += 1
      cursor = addDays(cursor, -1)
    }
  }

  return {
    currentStreak,
    longestStreak
  }
}

async function getDisplayUsers(userIds) {
  const normalizedUserIds = uniqueNonEmpty(userIds)
  if (normalizedUserIds.length === 0) {
    return new Map()
  }

  const profiles = await getRecordsByFieldValues('profiles', 'user_id', normalizedUserIds)
  const users = await getRecordsByFieldValues('users', 'id', normalizedUserIds)
  const profileMap = new Map((profiles || []).map((profile) => [profile.user_id, profile]))
  const userMap = new Map((users || []).map((user) => [user.id, user]))
  const displayMap = new Map()

  normalizedUserIds.forEach((userId) => {
    const profile = profileMap.get(userId)
    const user = userMap.get(userId)
    displayMap.set(userId, {
      nickname: profile?.nickname || user?.nickname || '匿名用户',
      avatar_url: profile?.avatar_url || user?.avatar_url || ''
    })
  })

  return displayMap
}

async function syncEcoAchievements(userId, statsRecord) {
  const existingAchievements = await queryAll('eco_achievements', {user_id: userId})
  const existingKeys = new Set((existingAchievements || []).map((item) => item.achievement_key))
  const totalPaperSaved = Number(statsRecord?.paper_saved || 0)
  const now = new Date().toISOString()

  for (const definition of ECO_ACHIEVEMENT_DEFINITIONS) {
    if (totalPaperSaved < definition.requirement || existingKeys.has(definition.key)) {
      continue
    }

    await addOne('eco_achievements', {
      id: generateId('eco_achievement'),
      user_id: userId,
      achievement_key: definition.key,
      achievement_name: definition.achievement_name,
      icon: definition.icon,
      description: definition.description,
      unlocked_at: now,
      created_at: now
    })
  }
}

async function readEcoStats(userId) {
  if (!userId) {
    return buildDefaultEcoStats()
  }

  const statsRecord = await querySingle('eco_reading_stats', {user_id: userId})
  if (!statsRecord) {
    return buildDefaultEcoStats()
  }

  const dailyRecords = await queryAll('eco_reading_daily', {user_id: userId})
  const today = toChinaDateString()
  const weekAgo = addDays(today, -6)

  const todayPaperSaved = dailyRecords
    .filter((item) => item.read_date === today)
    .reduce((sum, item) => sum + Number(item.paper_saved || 0), 0)

  const weeklyPaperSaved = dailyRecords
    .filter((item) => item.read_date >= weekAgo && item.read_date <= today)
    .reduce((sum, item) => sum + Number(item.paper_saved || 0), 0)

  const streakStats = computeStreakStats(dailyRecords.map((item) => item.read_date))
  const totalLeaves = Number(statsRecord.paper_saved || 0)

  return {
    todayPaperSaved,
    weeklyPaperSaved,
    totalPaperSaved: totalLeaves,
    totalLeaves,
    totalTrees: Math.floor(totalLeaves / 100),
    totalBooksCompleted: Number(statsRecord.stories_read_count || 0),
    currentStreak: streakStats.currentStreak,
    longestStreak: streakStats.longestStreak
  }
}

async function incrementEcoStatsForUser(userId, storyId) {
  if (!userId) {
    return {
      success: false,
      paperSaved: 0,
      leavesEarned: 0,
      totalLeaves: 0,
      newTrees: 0,
      totalTrees: 0
    }
  }

  const today = toChinaDateString()
  const now = new Date().toISOString()
  const previousStatsRecord = await querySingle('eco_reading_stats', {user_id: userId})
  const previousTotalLeaves = Number(previousStatsRecord?.paper_saved || 0)

  await addOne('eco_reading_daily', {
    id: generateId('eco_daily'),
    user_id: userId,
    story_id: storyId || null,
    read_date: today,
    paper_saved: 1,
    created_at: now
  })

  if (previousStatsRecord) {
    await updateWhere(
      'eco_reading_stats',
      {user_id: userId},
      {
        stories_read_count: Number(previousStatsRecord.stories_read_count || 0) + 1,
        paper_saved: previousTotalLeaves + 1,
        last_read_at: now,
        updated_at: now
      }
    )
  } else {
    await addOne('eco_reading_stats', {
      id: generateId('eco_stats'),
      user_id: userId,
      stories_read_count: 1,
      paper_saved: 1,
      last_read_at: now,
      created_at: now,
      updated_at: now
    })
  }

  const latestStatsRecord = await querySingle('eco_reading_stats', {user_id: userId})
  await syncEcoAchievements(userId, latestStatsRecord)

  const totalLeaves = Number(latestStatsRecord?.paper_saved || 0)
  const previousTrees = Math.floor(previousTotalLeaves / 100)
  const totalTrees = Math.floor(totalLeaves / 100)

  return {
    success: true,
    paperSaved: 1,
    leavesEarned: 1,
    totalLeaves,
    newTrees: Math.max(0, totalTrees - previousTrees),
    totalTrees
  }
}

async function buildAbilityReport(userId, periodDays) {
  const endDate = new Date()
  const startDate = new Date()
  startDate.setDate(startDate.getDate() - periodDays)

  const startTimestamp = startDate.getTime()
  const endTimestamp = endDate.getTime()

  const readingHistoryAll = await queryAll('reading_history', {user_id: userId})
  const readingHistory = filterByDateRange(readingHistoryAll, ['last_read_at', 'created_at'], startTimestamp, endTimestamp)

  const storyIds = uniqueNonEmpty(readingHistory.map((item) => item.story_id))
  const stories = await getRecordsByFieldValues('stories', 'id', storyIds)
  const storyMap = new Map((stories || []).map((story) => [story.id, story]))

  const storyAnswersAll = await queryAll('story_answers', {user_id: userId})
  const storyAnswers = filterByDateRange(storyAnswersAll, ['created_at', 'answered_at'], startTimestamp, endTimestamp)

  const legacyAnswersAll = await queryAll('user_answers', {user_id: userId})
  const legacyAnswers = filterByDateRange(legacyAnswersAll, ['created_at', 'answered_at'], startTimestamp, endTimestamp)

  const answers = storyAnswers.length > 0 ? storyAnswers : legacyAnswers

  const conversationsAll = await queryAll('ai_conversations', {user_id: userId})
  const conversations = filterByDateRange(conversationsAll, ['created_at', 'updated_at'], startTimestamp, endTimestamp)
  const conversationIds = uniqueNonEmpty(conversations.map((item) => item.id))
  const messagesAll = await getRecordsByFieldValues('ai_messages', 'conversation_id', conversationIds)
  const messages = filterByDateRange(messagesAll, ['created_at'], startTimestamp, endTimestamp)

  const achievementsAll = await queryAll('user_achievements', {user_id: userId})
  const achievements = filterByDateRange(achievementsAll, ['unlocked_at', 'created_at'], startTimestamp, endTimestamp)

  const readingCount = readingHistory.length
  const readingDuration = readingHistory.reduce((sum, item) => sum + Number(item.reading_duration || 0), 0)
  const completedStories = countCompletedStories(readingHistory)
  const interactionCount = answers.length + messages.filter((item) => item.role === 'user').length
  const achievementCount = achievements.length

  const themeCount = {}
  storyIds.forEach((storyId) => {
    const story = storyMap.get(storyId)
    const theme = story?.theme || '其他'
    themeCount[theme] = (themeCount[theme] || 0) + 1
  })

  const favoriteThemes = Object.entries(themeCount)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([theme]) => theme)

  const hasCorrectFlag = answers.some((item) => typeof item?.is_correct === 'boolean')
  const correctAnswers = hasCorrectFlag ? answers.filter((item) => item?.is_correct === true).length : 0
  const completionRate = readingCount > 0 ? (completedStories / readingCount) * 100 : 0

  let comprehensionScore = 0

  if (hasCorrectFlag && answers.length > 0) {
    comprehensionScore = (correctAnswers / answers.length) * 100
  } else if (answers.length > 0) {
    comprehensionScore = Math.min(100, 55 + answers.length * 8 + Math.min(completedStories * 5, 20))
  } else if (completedStories > 0) {
    comprehensionScore = Math.min(85, 40 + completedStories * 8)
  }

  const engagementScore = Math.min(100, completionRate * 0.6 + Math.min(interactionCount * 5, 40))
  const overallScore = comprehensionScore * 0.4 + engagementScore * 0.6
  const vocabularyGrowth = Math.max(0, Math.round(readingCount * 5 + interactionCount * 2))

  const strengths = []
  const improvements = []
  const recommendations = []

  if (comprehensionScore >= 80) {
    strengths.push('理解能力优秀')
  } else if (comprehensionScore < 60) {
    improvements.push('理解能力需要加强')
  }

  if (completionRate >= 80) {
    strengths.push('阅读完成度高')
  } else if (completionRate < 50) {
    improvements.push('建议提升阅读完成度')
  }

  if (interactionCount >= 10) {
    strengths.push('互动积极性高')
  } else if (interactionCount < 3) {
    improvements.push('可以增加互动参与')
  }

  if (achievementCount >= 3) {
    strengths.push('成就解锁表现出色')
  }

  if (readingCount < 5) {
    recommendations.push('建议保持稳定阅读频率，每周至少完成 5 个故事')
  }

  if (favoriteThemes.length > 0) {
    recommendations.push(`孩子偏好 ${favoriteThemes.join('、')} 主题，可以继续围绕这些方向扩展阅读`)
  }

  if (comprehensionScore < 70) {
    recommendations.push('阅读结束后可以多进行提问和复述，帮助强化理解能力')
  }

  if (interactionCount < 5) {
    recommendations.push('建议多使用互动问答和 AI 对话功能，提升表达与思考参与度')
  }

  let summary = `在过去 ${periodDays} 天里，孩子共阅读了 ${readingCount} 个故事，总阅读时长约 ${Math.round(
    readingDuration / 60
  )} 小时。`

  if (overallScore >= 80) {
    summary += '整体表现优秀，建议继续保持。'
  } else if (overallScore >= 60) {
    summary += '整体表现良好，继续积累会有明显提升。'
  } else {
    summary += '当前还需要更多陪伴与练习，建议从稳定阅读习惯开始。'
  }

  const now = new Date().toISOString()
  const report = {
    id: generateId('ability_report'),
    user_id: userId,
    report_period_start: startDate.toISOString().slice(0, 10),
    report_period_end: endDate.toISOString().slice(0, 10),
    reading_count: readingCount,
    reading_duration: readingDuration,
    completed_stories: completedStories,
    favorite_themes: favoriteThemes,
    interaction_count: interactionCount,
    achievement_count: achievementCount,
    vocabulary_growth: vocabularyGrowth,
    comprehension_score: Math.round(comprehensionScore * 100) / 100,
    engagement_score: Math.round(engagementScore * 100) / 100,
    overall_score: Math.round(overallScore * 100) / 100,
    strengths,
    improvements,
    recommendations,
    summary,
    created_at: now
  }

  await addOne('ability_reports', report)
  return report
}

async function generateFamilyInvitationCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = Math.random().toString(36).slice(2, 8).toUpperCase()
    const existing = await querySingle('family_voice_invitations', {invitation_code: code})

    if (!existing) {
      return code
    }
  }

  throw new Error('生成邀请码失败，请稍后重试')
}

const actionHandlers = {
  async getUserAnswers(event) {
    const answers = await queryAll('user_answers', {
      user_id: event.userId,
      question_id: event.questionId
    })

    return {
      success: true,
      data: sortRecords(answers, 'created_at', 'desc')
    }
  },

  async saveAIGeneratedStory(event) {
    const record = await addOne('ai_generated_stories', {
      id: generateId('ai_story'),
      user_id: event.userId,
      theme: event.theme,
      characters: Array.isArray(event.characters) ? event.characters : [],
      age_group: event.ageGroup,
      story_id: event.storyId || null,
      generation_params: event.generationParams || {},
      created_at: new Date().toISOString()
    })

    return {
      success: true,
      data: record
    }
  },

  async createStory(event) {
    const now = new Date().toISOString()
    const story = cleanRecord(event.story || {})
    const createdStory = await addOne('stories', {
      id: story.id || generateId('story'),
      title: story.title || '未命名故事',
      content: story.content || '',
      age_group: story.age_group || '通用',
      theme: story.theme || '通用',
      language: story.language || 'zh',
      cover_image: story.cover_image || null,
      duration_minutes: Number(story.duration_minutes || 0),
      scene_tags: Array.isArray(story.scene_tags) ? story.scene_tags : [],
      story_type: story.story_type || (event.userId ? 'user_generated' : 'featured'),
      is_interactive: Boolean(story.is_interactive),
      creator_id: event.userId || story.creator_id || null,
      created_at: story.created_at || now
    })

    return {
      success: true,
      data: createdStory
    }
  },

  async createStoryPages(event) {
    const now = new Date().toISOString()
    const pages = (event.pages || []).map((page, index) => ({
      id: generateId('story_page'),
      story_id: event.storyId,
      page_number: Number(page.page_number || index + 1),
      content: page.content || '',
      image_url: page.image_url || null,
      created_at: now
    }))

    return {
      success: true,
      data: sortRecords(await addMany('story_pages', pages), 'page_number', 'asc')
    }
  },

  async deleteUserStory(event) {
    const ownershipRecord = await querySingle('ai_generated_stories', {
      user_id: event.userId,
      story_id: event.storyId
    })
    const storyRecord = await querySingle('stories', {id: event.storyId})

    if (!ownershipRecord && storyRecord?.creator_id !== event.userId) {
      return {
        success: true,
        data: false
      }
    }

    const storyQuestions = await queryAll('story_questions', {story_id: event.storyId})
    const questionIds = uniqueNonEmpty(storyQuestions.map((item) => item.id))
    const conversations = await queryAll('ai_conversations', {story_id: event.storyId})
    const conversationIds = uniqueNonEmpty(conversations.map((item) => item.id))

    await removeWhere('reading_history', {story_id: event.storyId}).catch(() => 0)
    await removeWhere('favorites', {story_id: event.storyId}).catch(() => 0)
    await removeWhere('ai_generated_stories', {story_id: event.storyId}).catch(() => 0)
    await removeWhere('story_pages', {story_id: event.storyId}).catch(() => 0)
    await removeWhere('story_questions', {story_id: event.storyId}).catch(() => 0)
    await removeWhere('story_branches', {story_id: event.storyId}).catch(() => 0)
    await removeWhere('user_story_choices', {story_id: event.storyId}).catch(() => 0)
    await removeWhere('family_voice_invitations', {story_id: event.storyId}).catch(() => 0)
    await removeWhere('family_voice_recordings', {story_id: event.storyId}).catch(() => 0)
    await removeWhere('story_sound_effects', {story_id: event.storyId}).catch(() => 0)
    await removeWhere('content_reports', {content_id: event.storyId}).catch(() => 0)
    await removeWhere('stories', {id: event.storyId}).catch(() => 0)

    if (questionIds.length > 0) {
      const storyAnswers = await getRecordsByFieldValues('story_answers', 'question_id', questionIds)
      const legacyAnswers = await getRecordsByFieldValues('user_answers', 'question_id', questionIds)

      for (const answer of storyAnswers) {
        await removeWhere('story_answers', {id: answer.id}).catch(() => 0)
      }

      for (const answer of legacyAnswers) {
        await removeWhere('user_answers', {id: answer.id}).catch(() => 0)
      }
    }

    for (const conversationId of conversationIds) {
      await removeWhere('ai_messages', {conversation_id: conversationId}).catch(() => 0)
      await removeWhere('ai_conversations', {id: conversationId}).catch(() => 0)
    }

    return {
      success: true,
      data: true
    }
  },

  async getUserAIStories(event) {
    const relations = sortRecords(await queryAll('ai_generated_stories', {user_id: event.userId}), 'created_at', 'desc')
    const storyIds = uniqueNonEmpty(relations.map((item) => item.story_id))
    const stories = await getRecordsByFieldValues('stories', 'id', storyIds)
    const storyMap = new Map((stories || []).map((story) => [story.id, story]))

    return {
      success: true,
      data: relations.map((item) => storyMap.get(item.story_id)).filter(Boolean)
    }
  },

  async getStoryBranches(event) {
    const branches = await queryAll('story_branches', {story_id: event.storyId})
    return {
      success: true,
      data: sortRecords(branches, 'created_at', 'asc')
    }
  },

  async getStoryBranchNode(event) {
    return {
      success: true,
      data: (await querySingle('story_branches', {
        story_id: event.storyId,
        node_id: event.nodeId
      })) || null
    }
  },

  async saveUserStoryChoice(event) {
    await addOne('user_story_choices', {
      id: generateId('story_choice'),
      user_id: event.userId,
      story_id: event.storyId,
      node_id: event.nodeId,
      choice_index: Number(event.choiceIndex || 0),
      choice_text: event.choiceText || null,
      created_at: new Date().toISOString()
    })

    return {
      success: true,
      data: true
    }
  },

  async getUserStoryChoices(event) {
    const choices = await queryAll('user_story_choices', {
      user_id: event.userId,
      story_id: event.storyId
    })

    return {
      success: true,
      data: sortRecords(choices, 'created_at', 'asc')
    }
  },

  async createStoryBranch(event) {
    await addOne('story_branches', {
      id: generateId('story_branch'),
      story_id: event.branchData.story_id,
      node_id: event.branchData.node_id,
      content: event.branchData.content || '',
      choices: Array.isArray(event.branchData.choices) ? event.branchData.choices : null,
      parent_node_id: event.branchData.parent_node_id || null,
      is_ending: Boolean(event.branchData.is_ending),
      created_at: new Date().toISOString()
    })

    return {
      success: true,
      data: true
    }
  },

  async createFamilyVoiceInvitation(event) {
    const invitationCode = await generateFamilyInvitationCode()
    const now = new Date().toISOString()
    const expiresAt = new Date()
    expiresAt.setDate(expiresAt.getDate() + 7)

    await addOne('family_voice_invitations', {
      id: generateId('family_invitation'),
      story_id: event.invitationData.story_id,
      inviter_id: event.invitationData.inviter_id,
      invitee_name: event.invitationData.invitee_name,
      invitation_code: invitationCode,
      status: 'pending',
      segment_description: event.invitationData.segment_description || null,
      created_at: now,
      updated_at: now,
      expires_at: expiresAt.toISOString()
    })

    return {
      success: true,
      data: {
        success: true,
        invitation_code: invitationCode
      }
    }
  },

  async getInvitationByCode(event) {
    return {
      success: true,
      data:
        (await querySingle('family_voice_invitations', {
          invitation_code: String(event.invitationCode || '').toUpperCase()
        })) || null
    }
  },

  async updateInvitationStatus(event) {
    const updated = await updateWhere(
      'family_voice_invitations',
      {id: event.invitationId},
      {
        status: event.status,
        updated_at: new Date().toISOString()
      }
    )

    return {
      success: true,
      data: updated > 0
    }
  },

  async saveFamilyVoiceRecording(event) {
    await addOne('family_voice_recordings', {
      id: generateId('family_recording'),
      story_id: event.recordingData.story_id,
      invitation_id: event.recordingData.invitation_id || null,
      recorder_name: event.recordingData.recorder_name,
      audio_url: event.recordingData.audio_url,
      segment_index:
        event.recordingData.segment_index === undefined ? null : Number(event.recordingData.segment_index),
      duration_seconds:
        event.recordingData.duration_seconds === undefined ? null : Number(event.recordingData.duration_seconds),
      created_at: new Date().toISOString()
    })

    return {
      success: true,
      data: true
    }
  },

  async getFamilyVoiceRecordings(event) {
    const recordings = await queryAll('family_voice_recordings', {story_id: event.storyId})
    const sortedRecordings = [...recordings].sort((left, right) => {
      const leftIndex = typeof left.segment_index === 'number' ? left.segment_index : Number.MAX_SAFE_INTEGER
      const rightIndex = typeof right.segment_index === 'number' ? right.segment_index : Number.MAX_SAFE_INTEGER

      if (leftIndex !== rightIndex) {
        return leftIndex - rightIndex
      }

      return toTimestamp(left.created_at) - toTimestamp(right.created_at)
    })

    return {
      success: true,
      data: sortedRecordings
    }
  },

  async getUserInvitations(event) {
    const invitations = await queryAll('family_voice_invitations', {inviter_id: event.userId})
    return {
      success: true,
      data: sortRecords(invitations, 'created_at', 'desc')
    }
  },

  async getStorySoundEffects(event) {
    const effects = await queryAll('story_sound_effects', {story_id: event.storyId})
    return {
      success: true,
      data: sortRecords(effects, 'created_at', 'asc')
    }
  },

  async addStorySoundEffect(event) {
    await addOne('story_sound_effects', {
      id: generateId('story_sound'),
      story_id: event.effectData.story_id,
      keyword: event.effectData.keyword,
      sound_effect_url: event.effectData.sound_effect_url,
      sound_type: event.effectData.sound_type || null,
      created_at: new Date().toISOString()
    })

    return {
      success: true,
      data: true
    }
  },

  async createAIConversation(event) {
    // 确保集合存在
    await ensureCollectionExists('ai_conversations')
    
    const now = new Date().toISOString()
    const conversation = await addOne('ai_conversations', {
      id: generateId('conversation'),
      user_id: event.userId,
      story_id: event.storyId || null,
      title: event.title || 'AI 对话',
      context: event.context || null,
      created_at: now,
      updated_at: now
    })

    return {
      success: true,
      data: conversation.id
    }
  },

  async getUserConversations(event) {
    // 确保集合存在
    await ensureCollectionExists('ai_conversations')
    
    const conversations = await queryAll('ai_conversations', {user_id: event.userId})
    return {
      success: true,
      data: sortRecords(conversations, 'updated_at', 'desc')
    }
  },

  async getConversation(event) {
    return {
      success: true,
      data: (await querySingle('ai_conversations', {id: event.conversationId})) || null
    }
  },

  async addAIMessage(event) {
    const now = new Date().toISOString()
    
    // 确保集合存在
    await ensureCollectionExists('ai_messages')
    await ensureCollectionExists('ai_conversations')

    await addOne('ai_messages', {
      id: generateId('ai_message'),
      conversation_id: event.conversationId,
      role: event.role,
      content: event.content,
      audio_url: event.audioUrl || null,
      created_at: now
    })

    await updateWhere(
      'ai_conversations',
      {id: event.conversationId},
      {
        updated_at: now
      }
    ).catch(() => 0)

    return {
      success: true,
      data: true
    }
  },

  async getConversationMessages(event) {
    // 确保集合存在
    await ensureCollectionExists('ai_messages')
    
    const messages = await queryAll('ai_messages', {conversation_id: event.conversationId})
    return {
      success: true,
      data: sortRecords(messages, 'created_at', 'asc')
    }
  },

  async deleteConversation(event) {
    await removeWhere('ai_messages', {conversation_id: event.conversationId}).catch(() => 0)
    await removeWhere('ai_conversations', {id: event.conversationId}).catch(() => 0)

    return {
      success: true,
      data: true
    }
  },

  async generateAbilityReport(event) {
    const report = await buildAbilityReport(event.userId, Number(event.periodDays || 7))
    return {
      success: true,
      data: report.id
    }
  },

  async getUserReports(event) {
    const reports = await queryAll('ability_reports', {user_id: event.userId})
    return {
      success: true,
      data: sortRecords(reports, 'created_at', 'desc')
    }
  },

  async getReportById(event) {
    return {
      success: true,
      data: (await querySingle('ability_reports', {id: event.reportId})) || null
    }
  },

  async deleteReport(event) {
    const removed = await removeWhere('ability_reports', {id: event.reportId}).catch(() => 0)
    return {
      success: true,
      data: removed > 0
    }
  },

  async getEcoStats(event) {
    return {
      success: true,
      data: await readEcoStats(event.userId)
    }
  },

  async incrementEcoStats(event) {
    return {
      success: true,
      data: await incrementEcoStatsForUser(event.userId, event.storyId)
    }
  },

  async getEcoAchievements(event) {
    if (!event.userId) {
      return {
        success: true,
        data: []
      }
    }

    const statsRecord = await querySingle('eco_reading_stats', {user_id: event.userId})
    if (statsRecord) {
      await syncEcoAchievements(event.userId, statsRecord)
    }

    const achievements = await queryAll('eco_achievements', {user_id: event.userId})
    return {
      success: true,
      data: sortRecords(achievements, 'unlocked_at', 'desc')
    }
  },

  async getEcoLeaderboard(event) {
    const limit = Number(event.limit || 10)
    const today = toChinaDateString()
    const weekAgo = addDays(today, -6)

    const dailyRecords = await queryAll('eco_reading_daily')
    const weeklyRecords = dailyRecords.filter((item) => item.read_date >= weekAgo && item.read_date <= today)
    const leaderboardMap = new Map()

    weeklyRecords.forEach((record) => {
      const currentValue = leaderboardMap.get(record.user_id) || 0
      leaderboardMap.set(record.user_id, currentValue + Number(record.paper_saved || 0))
    })

    const ranking = Array.from(leaderboardMap.entries())
      .map(([userId, paperSaved]) => ({
        user_id: userId,
        paper_saved: paperSaved
      }))
      .sort((left, right) => right.paper_saved - left.paper_saved)
      .slice(0, limit)

    const displayUsers = await getDisplayUsers(ranking.map((item) => item.user_id))

    return {
      success: true,
      data: ranking.map((item) => ({
        user_id: item.user_id,
        paper_saved: item.paper_saved,
        profiles: displayUsers.get(item.user_id) || {
          nickname: '匿名用户',
          avatar_url: ''
        }
      }))
    }
  }
}

exports.main = async (event) => {
  const action = event?.action

  if (!action || typeof action !== 'string') {
    return {
      success: false,
      error: '缺少 action 参数'
    }
  }

  if (!ALLOWED_ACTIONS.has(action)) {
    return {
      success: false,
      error: `${CLOUD_FUNCTION_NAME} 不支持的 action: ${action}`,
      action
    }
  }

  const handler = actionHandlers[action]

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: `不支持的 action: ${action}`
    }
  }

  try {
    return await handler(event)
  } catch (error) {
    console.error(`[${CLOUD_FUNCTION_NAME}] ${action} 执行失败:`, error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action
    }
  }
}
