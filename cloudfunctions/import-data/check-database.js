/**
 * 检查微信云开发配置和数据库集合
 */

const cloud = require('wx-server-sdk')

// 初始化云开发环境
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()

/**
 * 检查数据库集合
 */
async function checkCollections() {
  console.log('===== 检查微信云开发数据库 =====\n')
  
  try {
    // 获取所有集合列表
    const collections = await db.listCollections()
    
    console.log('当前已创建的集合：')
    console.log('-------------------')
    
    if (collections.data.length === 0) {
      console.log('❌ 暂无任何集合，请先创建必要的集合')
    } else {
      collections.data.forEach((collection, index) => {
        console.log(`${index + 1}. ${collection.name}`)
      })
    }
    
    console.log('\n-------------------')
    
    // 检查必要的集合是否存在
    const requiredCollections = [
      'users',
      'stories',
      'profiles',
      'ai_generated_stories',
      'user_preferences'
    ]
    
    console.log('\n必要集合检查：')
    console.log('-------------------')
    
    const missingCollections = []
    
    for (const name of requiredCollections) {
      const exists = collections.data.some(c => c.name === name)
      if (exists) {
        console.log(`✅ ${name} - 已存在`)
      } else {
        console.log(`❌ ${name} - 不存在`)
        missingCollections.push(name)
      }
    }
    
    console.log('\n-------------------')
    
    if (missingCollections.length > 0) {
      console.log('\n⚠️  以下集合需要创建：')
      missingCollections.forEach(name => console.log(`   - ${name}`))
      console.log('\n请在微信开发者工具中：')
      console.log('1. 点击「云开发」按钮')
      console.log('2. 进入「数据库」页面')
      console.log('3. 点击「+」创建上述集合')
    } else {
      console.log('\n✅ 所有必要集合已创建！')
    }
    
  } catch (error) {
    console.error('❌ 检查失败:', error)
  }
}

// 执行检查
checkCollections().catch(console.error)

module.exports = {
  checkCollections
}
