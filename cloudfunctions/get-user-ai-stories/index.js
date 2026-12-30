const {handleGetUserAIStories} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetUserAIStories(event)
  } catch (error) {
    console.error('[get-user-ai-stories] getUserAIStories 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getUserAIStories'
    }
  }
}
