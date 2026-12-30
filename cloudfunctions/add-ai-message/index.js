const {handleAddAIMessage} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleAddAIMessage(event)
  } catch (error) {
    console.error('[add-ai-message] addAIMessage 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'addAIMessage'
    }
  }
}
