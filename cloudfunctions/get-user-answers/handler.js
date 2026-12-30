const {actionHandlers} = require('./common')

async function handleGetUserAnswers(event = {}) {
  const handler = actionHandlers['getUserAnswers']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getUserAnswers'
    }
  }

  return handler({
    ...event,
    action: 'getUserAnswers',
    __functionName: 'get-user-answers'
  })
}

module.exports = {handleGetUserAnswers}
