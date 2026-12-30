const {actionHandlers} = require('./common')

async function handleGetInvitationByCode(event = {}) {
  const handler = actionHandlers['getInvitationByCode']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getInvitationByCode'
    }
  }

  return handler({
    ...event,
    action: 'getInvitationByCode',
    __functionName: 'get-invitation-by-code'
  })
}

module.exports = {handleGetInvitationByCode}
