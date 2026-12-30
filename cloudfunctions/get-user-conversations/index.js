const {handleGetUserConversations} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetUserConversations(event)
  } catch (error) {
    console.error('[get-user-conversations] getUserConversations 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getUserConversations'
    }
  }
}
