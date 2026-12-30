const {actionHandlers} = require('./common')

async function handleDeleteUserStory(event = {}) {
  const handler = actionHandlers['deleteUserStory']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'deleteUserStory'
    }
  }

  return handler({
    ...event,
    action: 'deleteUserStory',
    __functionName: 'delete-user-story'
  })
}

module.exports = {handleDeleteUserStory}
