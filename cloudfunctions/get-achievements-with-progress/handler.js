const {actionHandlers} = require('./common')

async function handleGetAchievementsWithProgress(event = {}) {
  const handler = actionHandlers['getAchievementsWithProgress']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getAchievementsWithProgress'
    }
  }

  return handler({
    ...event,
    action: 'getAchievementsWithProgress',
    __functionName: 'get-achievements-with-progress'
  })
}

module.exports = {handleGetAchievementsWithProgress}
