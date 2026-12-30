const {handleAddStorySoundEffect} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleAddStorySoundEffect(event)
  } catch (error) {
    console.error('[add-story-sound-effect] addStorySoundEffect 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'addStorySoundEffect'
    }
  }
}
