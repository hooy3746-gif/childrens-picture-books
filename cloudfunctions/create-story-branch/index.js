const {handleCreateStoryBranch} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleCreateStoryBranch(event)
  } catch (error) {
    console.error('[create-story-branch] createStoryBranch 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'createStoryBranch'
    }
  }
}
