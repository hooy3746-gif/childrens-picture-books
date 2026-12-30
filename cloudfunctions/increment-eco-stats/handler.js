const {actionHandlers} = require('./common')

async function handleIncrementEcoStats(event = {}) {
  const handler = actionHandlers['incrementEcoStats']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'incrementEcoStats'
    }
  }

  return handler({
    ...event,
    action: 'incrementEcoStats',
    __functionName: 'increment-eco-stats'
  })
}

module.exports = {handleIncrementEcoStats}
