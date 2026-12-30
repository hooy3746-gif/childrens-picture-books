const {actionHandlers} = require('./common')

async function handleGenerateAbilityReport(event = {}) {
  const handler = actionHandlers['generateAbilityReport']

  if (typeof handler !== 'function') {
    return {
      success: false,
      error: '未找到对应的 action 处理器',
      action: 'generateAbilityReport'
    }
  }

  return handler({
    ...event,
    action: 'generateAbilityReport',
    __functionName: 'generate-ability-report'
  })
}

module.exports = {handleGenerateAbilityReport}
