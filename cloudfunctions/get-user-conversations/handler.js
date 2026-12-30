const {actionHandlers} = require('./common')

async function handleGetUserConversations(event = {}) {
  const handler = actionHandlers['getUserConversations']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getUserConversations'
    }
  }

  return handler({
    ...event,
    action: 'getUserConversations',
    __functionName: 'get-user-conversations'
  })
}

module.exports = {handleGetUserConversations}
