const {actionHandlers} = require('./common')

async function handleDeleteReport(event = {}) {
  const handler = actionHandlers['deleteReport']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'deleteReport'
    }
  }

  return handler({
    ...event,
    action: 'deleteReport',
    __functionName: 'delete-report'
  })
}

module.exports = {handleDeleteReport}
