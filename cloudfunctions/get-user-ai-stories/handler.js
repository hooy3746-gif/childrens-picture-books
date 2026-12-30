const {actionHandlers} = require('./common')

async function handleGetUserAIStories(event = {}) {
  const handler = actionHandlers['getUserAIStories']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getUserAIStories'
    }
  }

  return handler({
    ...event,
    action: 'getUserAIStories',
    __functionName: 'get-user-ai-stories'
  })
}

module.exports = {handleGetUserAIStories}
