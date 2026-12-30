const {actionHandlers} = require('./common')

async function handleGetEcoAchievements(event = {}) {
  const handler = actionHandlers['getEcoAchievements']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getEcoAchievements'
    }
  }

  return handler({
    ...event,
    action: 'getEcoAchievements',
    __functionName: 'get-eco-achievements'
  })
}

module.exports = {handleGetEcoAchievements}
