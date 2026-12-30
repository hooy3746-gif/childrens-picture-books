const {actionHandlers} = require('./common')

async function handleGetFamilyVoiceRecordings(event = {}) {
  const handler = actionHandlers['getFamilyVoiceRecordings']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getFamilyVoiceRecordings'
    }
  }

  return handler({
    ...event,
    action: 'getFamilyVoiceRecordings',
    __functionName: 'get-family-voice-recordings'
  })
}

module.exports = {handleGetFamilyVoiceRecordings}
