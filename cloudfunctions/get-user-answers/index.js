const {handleGetUserAnswers} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetUserAnswers(event)
  } catch (error) {
    console.error('[get-user-answers] getUserAnswers 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getUserAnswers'
    }
  }
}
