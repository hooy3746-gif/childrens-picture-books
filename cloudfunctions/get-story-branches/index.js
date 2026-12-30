const {handleGetStoryBranches} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetStoryBranches(event)
  } catch (error) {
    console.error('[get-story-branches] getStoryBranches 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getStoryBranches'
    }
  }
}
