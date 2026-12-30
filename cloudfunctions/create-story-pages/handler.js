const {actionHandlers} = require('./common')

async function handleCreateStoryPages(event = {}) {
  const handler = actionHandlers['createStoryPages']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'createStoryPages'
    }
  }

  return handler({
    ...event,
    action: 'createStoryPages',
    __functionName: 'create-story-pages'
  })
}

module.exports = {handleCreateStoryPages}
