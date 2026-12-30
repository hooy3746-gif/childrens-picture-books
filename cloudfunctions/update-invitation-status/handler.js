const {actionHandlers} = require('./common')

async function handleUpdateInvitationStatus(event = {}) {
  const handler = actionHandlers['updateInvitationStatus']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'updateInvitationStatus'
    }
  }

  return handler({
    ...event,
    action: 'updateInvitationStatus',
    __functionName: 'update-invitation-status'
  })
}

module.exports = {handleUpdateInvitationStatus}
