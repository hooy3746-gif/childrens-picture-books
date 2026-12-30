const {actionHandlers} = require('./common')

async function handleGetStorySoundEffects(event = {}) {
  const handler = actionHandlers['getStorySoundEffects']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'getStorySoundEffects'
    }
  }

  return handler({
    ...event,
    action: 'getStorySoundEffects',
    __functionName: 'get-story-sound-effects'
  })
}

module.exports = {handleGetStorySoundEffects}
