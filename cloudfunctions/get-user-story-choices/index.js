const {handleGetUserStoryChoices} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetUserStoryChoices(event)
  } catch (error) {
    console.error('[get-user-story-choices] getUserStoryChoices 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getUserStoryChoices'
    }
  }
}
