const {actionHandlers} = require('./common')

async function handleSaveFamilyVoiceRecording(event = {}) {
  const handler = actionHandlers['saveFamilyVoiceRecording']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'saveFamilyVoiceRecording'
    }
  }

  return handler({
    ...event,
    action: 'saveFamilyVoiceRecording',
    __functionName: 'save-family-voice-recording'
  })
}

module.exports = {handleSaveFamilyVoiceRecording}
