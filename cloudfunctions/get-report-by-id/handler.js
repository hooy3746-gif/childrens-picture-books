const {actionHandlers} = require('./common')

async function handleGetReportById(event = {}) {
  const handler = actionHandlers['getReportById']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getReportById'
    }
  }

  return handler({
    ...event,
    action: 'getReportById',
    __functionName: 'get-report-by-id'
  })
}

module.exports = {handleGetReportById}
