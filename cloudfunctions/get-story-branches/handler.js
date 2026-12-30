const {actionHandlers} = require('./common')

async function handleGetStoryBranches(event = {}) {
  const handler = actionHandlers['getStoryBranches']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getStoryBranches'
    }
  }

  return handler({
    ...event,
    action: 'getStoryBranches',
    __functionName: 'get-story-branches'
  })
}

module.exports = {handleGetStoryBranches}
