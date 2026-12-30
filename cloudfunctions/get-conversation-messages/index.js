const {handleGetConversationMessages} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetConversationMessages(event)
  } catch (error) {
    console.error('[get-conversation-messages] getConversationMessages 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getConversationMessages'
    }
  }
}
