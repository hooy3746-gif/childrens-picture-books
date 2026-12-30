const {actionHandlers} = require('./common')

async function handleSaveUserStoryChoice(event = {}) {
  const handler = actionHandlers['saveUserStoryChoice']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'saveUserStoryChoice'
    }
  }

  return handler({
    ...event,
    action: 'saveUserStoryChoice',
    __functionName: 'save-user-story-choice'
  })
}

module.exports = {handleSaveUserStoryChoice}
