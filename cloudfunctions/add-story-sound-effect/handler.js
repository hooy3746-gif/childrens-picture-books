const {actionHandlers} = require('./common')

async function handleAddStorySoundEffect(event = {}) {
  const handler = actionHandlers['addStorySoundEffect']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'addStorySoundEffect'
    }
  }

  return handler({
    ...event,
    action: 'addStorySoundEffect',
    __functionName: 'add-story-sound-effect'
  })
}

module.exports = {handleAddStorySoundEffect}
