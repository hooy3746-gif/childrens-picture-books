const {actionHandlers} = require('./common')

async function handleGetConversation(event = {}) {
  const handler = actionHandlers['getConversation']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getConversation'
    }
  }

  return handler({
    ...event,
    action: 'getConversation',
    __functionName: 'get-conversation'
  })
}

module.exports = {handleGetConversation}
