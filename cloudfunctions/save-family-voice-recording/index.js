const {handleSaveFamilyVoiceRecording} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleSaveFamilyVoiceRecording(event)
  } catch (error) {
    console.error('[save-family-voice-recording] saveFamilyVoiceRecording 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'saveFamilyVoiceRecording'
    }
  }
}
