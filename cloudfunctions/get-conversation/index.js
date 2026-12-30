const {handleGetConversation} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetConversation(event)
  } catch (error) {
    console.error('[get-conversation] getConversation 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getConversation'
    }
  }
}
