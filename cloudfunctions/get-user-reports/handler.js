const {actionHandlers} = require('./common')

async function handleGetUserReports(event = {}) {
  const handler = actionHandlers['getUserReports']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getUserReports'
    }
  }

  return handler({
    ...event,
    action: 'getUserReports',
    __functionName: 'get-user-reports'
  })
}

module.exports = {handleGetUserReports}
