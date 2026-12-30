const {handleCreateStoryPages} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleCreateStoryPages(event)
  } catch (error) {
    console.error('[create-story-pages] createStoryPages 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'createStoryPages'
    }
  }
}
