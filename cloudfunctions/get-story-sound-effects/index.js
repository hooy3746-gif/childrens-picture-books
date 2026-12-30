const {handleGetStorySoundEffects} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetStorySoundEffects(event)
  } catch (error) {
    console.error('[get-story-sound-effects] getStorySoundEffects 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getStorySoundEffects'
    }
  }
}
