const {handleCreateAIConversation} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleCreateAIConversation(event)
  } catch (error) {
    console.error('[create-ai-conversation] createAIConversation 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'createAIConversation'
    }
  }
}
