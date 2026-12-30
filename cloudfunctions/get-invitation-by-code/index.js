const {handleGetInvitationByCode} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetInvitationByCode(event)
  } catch (error) {
    console.error('[get-invitation-by-code] getInvitationByCode 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getInvitationByCode'
    }
  }
}
