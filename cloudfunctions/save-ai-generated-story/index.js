const {handleSaveAIGeneratedStory} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleSaveAIGeneratedStory(event)
  } catch (error) {
    console.error('[save-ai-generated-story] saveAIGeneratedStory 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'saveAIGeneratedStory'
    }
  }
}
