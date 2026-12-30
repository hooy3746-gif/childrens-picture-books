const {actionHandlers} = require('./common')

async function handleSaveAIGeneratedStory(event = {}) {
  const handler = actionHandlers['saveAIGeneratedStory']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'saveAIGeneratedStory'
    }
  }

  return handler({
    ...event,
    action: 'saveAIGeneratedStory',
    __functionName: 'save-ai-generated-story'
  })
}

module.exports = {handleSaveAIGeneratedStory}
