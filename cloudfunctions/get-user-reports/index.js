const {handleGetUserReports} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetUserReports(event)
  } catch (error) {
    console.error('[get-user-reports] getUserReports 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getUserReports'
    }
  }
}
