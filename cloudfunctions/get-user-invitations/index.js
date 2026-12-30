const {handleGetUserInvitations} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetUserInvitations(event)
  } catch (error) {
    console.error('[get-user-invitations] getUserInvitations 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getUserInvitations'
    }
  }
}
