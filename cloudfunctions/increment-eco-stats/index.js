const {handleIncrementEcoStats} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleIncrementEcoStats(event)
  } catch (error) {
    console.error('[increment-eco-stats] incrementEcoStats 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'incrementEcoStats'
    }
  }
}
