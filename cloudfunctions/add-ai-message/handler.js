const {actionHandlers} = require('./common')

async function handleAddAIMessage(event = {}) {
  const handler = actionHandlers['addAIMessage']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'addAIMessage'
    }
  }

  return handler({
    ...event,
    action: 'addAIMessage',
    __functionName: 'add-ai-message'
  })
}

module.exports = {handleAddAIMessage}
