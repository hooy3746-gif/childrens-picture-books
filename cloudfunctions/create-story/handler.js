const {actionHandlers} = require('./common')

async function handleCreateStory(event = {}) {
  const handler = actionHandlers['createStory']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'createStory'
    }
  }

  return handler({
    ...event,
    action: 'createStory',
    __functionName: 'create-story'
  })
}

module.exports = {handleCreateStory}
