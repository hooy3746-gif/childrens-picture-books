const {handleGetStoryBranchNode} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetStoryBranchNode(event)
  } catch (error) {
    console.error('[get-story-branch-node] getStoryBranchNode 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getStoryBranchNode'
    }
  }
}
