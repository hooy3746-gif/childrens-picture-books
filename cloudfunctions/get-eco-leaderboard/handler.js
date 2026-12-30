const {actionHandlers} = require('./common')

async function handleGetEcoLeaderboard(event = {}) {
  const handler = actionHandlers['getEcoLeaderboard']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getEcoLeaderboard'
    }
  }

  return handler({
    ...event,
    action: 'getEcoLeaderboard',
    __functionName: 'get-eco-leaderboard'
  })
}

module.exports = {handleGetEcoLeaderboard}
