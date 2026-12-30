const {handleGetEcoStats} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetEcoStats(event)
  } catch (error) {
    console.error('[get-eco-stats] getEcoStats 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getEcoStats'
    }
  }
}
