const {handleCreateFamilyVoiceInvitation} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleCreateFamilyVoiceInvitation(event)
  } catch (error) {
    console.error('[create-family-voice-invitation] createFamilyVoiceInvitation 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'createFamilyVoiceInvitation'
    }
  }
}
