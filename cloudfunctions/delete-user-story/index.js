const {handleDeleteUserStory} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleDeleteUserStory(event)
  } catch (error) {
    console.error('[delete-user-story] deleteUserStory 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'deleteUserStory'
    }
  }
}
