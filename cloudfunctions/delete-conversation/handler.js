const {actionHandlers} = require('./common')

async function handleDeleteConversation(event = {}) {
  const handler = actionHandlers['deleteConversation']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'deleteConversation'
    }
  }

  return handler({
    ...event,
    action: 'deleteConversation',
    __functionName: 'delete-conversation'
  })
}

module.exports = {handleDeleteConversation}
