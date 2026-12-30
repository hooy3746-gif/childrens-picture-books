const {handleGetReportById} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGetReportById(event)
  } catch (error) {
    console.error('[get-report-by-id] getReportById 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'getReportById'
    }
  }
}
