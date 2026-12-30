/**
 * 微信云开发 - 为故事添加音频播放支持
 * 批量更新故事数据，添加音频相关字段
 */

const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

/**
 * 批量更新所有故事，添加音频播放支持字段
 */
async function addAudioSupportToStories() {
  console.log('========================================')
  console.log('🎵 开始为故事添加音频播放支持')
  console.log('========================================')
  
  const results = {
    total: 0,
    success: 0,
    failed: 0
  }
  
  try {
    // 获取所有故事
    const allStories = await db.collection('stories').get()
    results.total = allStories.data.length
    
    console.log(`找到 ${results.total} 个故事`)
    
    // 批量更新
    const batchSize = 50
    for (let i = 0; i < allStories.data.length; i += batchSize) {
      const batch = allStories.data.slice(i, i + batchSize)
      
      const updatePromises = batch.map(async (story) => {
        try {
          // 构建更新数据
          const updateData = {
            // 音频支持标记
            has_audio: true,
            audio_type: 'tts', // tts=实时合成，file=预生成文件
            
            // 默认音色配置
            default_voice_style: 'zh_female_gentle',
            
            // 可用音色列表
            available_voices: [
              { id: 'zh_female_gentle', name: '温柔女声', gender: 'female', description: '适合睡前故事' },
              { id: 'zh_female_sweet', name: '甜美童声', gender: 'female', description: '适合童话故事' },
              { id: 'zh_male_warm', name: '温暖男声', gender: 'male', description: '适合寓言故事' },
              { id: 'zh_female_story', name: '故事姐姐', gender: 'female', description: '适合成长故事' }
            ],
            
            // 音频播放配置
            audio_config: {
              enable_speed_control: true, // 支持语速调节
              enable_pitch_control: false, // 不支持音调调节
              enable_volume_control: true, // 支持音量调节
              default_speed: 1.0, // 默认语速
              default_volume: 1.0, // 默认音量
              min_speed: 0.5, // 最小语速
              max_speed: 2.0 // 最大语速
            },
            
            // 估算音频时长（秒）
            estimated_audio_duration: story.content ? Math.ceil(story.content.length / 3.5) : 0,
            
            // 更新时间
            updated_at: db.serverDate()
          }
          
          // 执行更新
          await db.collection('stories').doc(story._id).update({
            data: updateData
          })
          
          console.log(`✅ ${story.title} 更新成功`)
          return { success: true, storyId: story.id }
          
        } catch (error) {
          console.error(`❌ ${story.title} 更新失败:`, error.message)
          return { success: false, storyId: story.id, error: error.message }
        }
      })
      
      // 等待批次完成
      const batchResults = await Promise.all(updatePromises)
      
      // 统计结果
      batchResults.forEach(result => {
        if (result.success) {
          results.success++
        } else {
          results.failed++
        }
      })
      
      console.log(`批次 ${Math.floor(i / batchSize) + 1} 完成，成功 ${batchResults.filter(r => r.success).length}/${batchResults.length}`)
      
      // 添加延迟，避免请求过快
      await new Promise(resolve => setTimeout(resolve, 500))
    }
    
    console.log('\n========================================')
    console.log('📊 更新完成统计:')
    console.log('========================================')
    console.log(`📚 总计：${results.total} 个故事`)
    console.log(`✅ 成功：${results.success} 个`)
    console.log(`❌ 失败：${results.failed} 个`)
    console.log('========================================')
    
    return {
      success: true,
      ...results
    }
    
  } catch (error) {
    console.error('批量更新失败:', error)
    return {
      success: false,
      error: error.message,
      ...results
    }
  }
}

// 云函数入口
exports.main = async (event, context) => {
  console.log('开始执行云函数：addAudioSupportToStories')
  const result = await addAudioSupportToStories()
  console.log('云函数执行完成:', result)
  return result
}

// 如果是本地运行，直接执行
if (require.main === module) {
  addAudioSupportToStories().catch(console.error)
}
