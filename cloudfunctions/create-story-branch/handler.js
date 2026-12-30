const {actionHandlers} = require('./common')

async function handleCreateStoryBranch(event = {}) {
  const handler = actionHandlers['createStoryBranch']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'createStoryBranch'
    }
  }

  return handler({
    ...event,
    action: 'createStoryBranch',
    __functionName: 'create-story-branch'
  })
}

module.exports = {handleCreateStoryBranch}
