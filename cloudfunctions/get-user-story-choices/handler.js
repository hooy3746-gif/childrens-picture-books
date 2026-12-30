const {actionHandlers} = require('./common')

async function handleGetUserStoryChoices(event = {}) {
  const handler = actionHandlers['getUserStoryChoices']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getUserStoryChoices'
    }
  }

  return handler({
    ...event,
    action: 'getUserStoryChoices',
    __functionName: 'get-user-story-choices'
  })
}

module.exports = {handleGetUserStoryChoices}
