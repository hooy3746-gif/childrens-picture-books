const {actionHandlers} = require('./common')

async function handleCreateAIConversation(event = {}) {
  const handler = actionHandlers['createAIConversation']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'createAIConversation'
    }
  }

  return handler({
    ...event,
    action: 'createAIConversation',
    __functionName: 'create-ai-conversation'
  })
}

module.exports = {handleCreateAIConversation}
