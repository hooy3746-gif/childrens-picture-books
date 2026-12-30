const {handleGetEcoLeaderboard} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetEcoLeaderboard(event)
  } catch (error) {
    console.error('[get-eco-leaderboard] getEcoLeaderboard 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getEcoLeaderboard'
    }
  }
}
