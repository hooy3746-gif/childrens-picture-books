const {handleGetAchievementsWithProgress} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetAchievementsWithProgress(event)
  } catch (error) {
    console.error('[get-achievements-with-progress] getAchievementsWithProgress 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getAchievementsWithProgress'
    }
  }
}
