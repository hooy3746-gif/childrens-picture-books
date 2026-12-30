const {handleDeleteReport} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleDeleteReport(event)
  } catch (error) {
    console.error('[delete-report] deleteReport 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'deleteReport'
    }
  }
}
