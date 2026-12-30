const {handleGenerateAbilityReport} = require('./handler')

exports.main = async (event = {}) => {
  try {
    return await handleGenerateAbilityReport(event)
  } catch (error) {
    console.error('[generate-ability-report] generateAbilityReport 执行失败:', error)
    return {
      success: false,
      error: error?.message || '执行失败',
      action: 'generateAbilityReport'
    }
  }
}
