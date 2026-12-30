const {handleCreateStory} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleCreateStory(event)
  } catch (error) {
    console.error('[create-story] createStory 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'createStory'
    }
  }
}
