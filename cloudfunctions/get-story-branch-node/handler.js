const {actionHandlers} = require('./common')

async function handleGetStoryBranchNode(event = {}) {
  const handler = actionHandlers['getStoryBranchNode']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getStoryBranchNode'
    }
  }

  return handler({
    ...event,
    action: 'getStoryBranchNode',
    __functionName: 'get-story-branch-node'
  })
}

module.exports = {handleGetStoryBranchNode}
