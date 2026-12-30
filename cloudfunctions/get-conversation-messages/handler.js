const {actionHandlers} = require('./common')

async function handleGetConversationMessages(event = {}) {
  const handler = actionHandlers['getConversationMessages']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getConversationMessages'
    }
  }

  return handler({
    ...event,
    action: 'getConversationMessages',
    __functionName: 'get-conversation-messages'
  })
}

module.exports = {handleGetConversationMessages}
