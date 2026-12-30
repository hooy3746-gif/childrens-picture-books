const {handleDeleteConversation} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleDeleteConversation(event)
  } catch (error) {
    console.error('[delete-conversation] deleteConversation 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'deleteConversation'
    }
  }
}
