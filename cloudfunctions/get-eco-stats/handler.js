const {actionHandlers} = require('./common')

async function handleGetEcoStats(event = {}) {
  const handler = actionHandlers['getEcoStats']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getEcoStats'
    }
  }

  return handler({
    ...event,
    action: 'getEcoStats',
    __functionName: 'get-eco-stats'
  })
}

module.exports = {handleGetEcoStats}
