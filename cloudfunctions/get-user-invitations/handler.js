const {actionHandlers} = require('./common')

async function handleGetUserInvitations(event = {}) {
  const handler = actionHandlers['getUserInvitations']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getUserInvitations'
    }
  }

  return handler({
    ...event,
    action: 'getUserInvitations',
    __functionName: 'get-user-invitations'
  })
}

module.exports = {handleGetUserInvitations}
