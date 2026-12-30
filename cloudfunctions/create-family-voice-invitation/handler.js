const {actionHandlers} = require('./common')

async function handleCreateFamilyVoiceInvitation(event = {}) {
  const handler = actionHandlers['createFamilyVoiceInvitation']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'createFamilyVoiceInvitation'
    }
  }

  return handler({
    ...event,
    action: 'createFamilyVoiceInvitation',
    __functionName: 'create-family-voice-invitation'
  })
}

module.exports = {handleCreateFamilyVoiceInvitation}
