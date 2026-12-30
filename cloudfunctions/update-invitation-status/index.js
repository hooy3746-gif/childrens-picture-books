const {handleUpdateInvitationStatus} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleUpdateInvitationStatus(event)
  } catch (error) {
    console.error('[update-invitation-status] updateInvitationStatus 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'updateInvitationStatus'
    }
  }
}
