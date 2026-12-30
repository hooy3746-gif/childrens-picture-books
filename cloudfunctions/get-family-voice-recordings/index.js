const {handleGetFamilyVoiceRecordings} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetFamilyVoiceRecordings(event)
  } catch (error) {
    console.error('[get-family-voice-recordings] getFamilyVoiceRecordings 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getFamilyVoiceRecordings'
    }
  }
}
