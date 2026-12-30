const {handleSaveUserStoryChoice} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleSaveUserStoryChoice(event)
  } catch (error) {
    console.error('[save-user-story-choice] saveUserStoryChoice 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'saveUserStoryChoice'
    }
  }
}
