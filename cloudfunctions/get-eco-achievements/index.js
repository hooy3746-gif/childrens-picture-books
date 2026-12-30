const {handleGetEcoAchievements} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetEcoAchievements(event)
  } catch (error) {
    console.error('[get-eco-achievements] getEcoAchievements 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getEcoAchievements'
    }
  }
}
