/**
 * 微信云开发 - 更新 200 个故事数据
 * 添加音频播放支持字段
 */

const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

/**
 * 批量更新故事数据，添加音频播放支持
 */
async function updateStoriesWithAudioSupport() {
  console.log('========================================')
  console.log('🎵 开始为故事添加音频播放支持')
  console.log('========================================')
  
  const results = {
    success: 0,
    failed: 0,
    total: 0
  }
  
  // 获取所有故事
  const batchSize = 100
  let skip = 0
  let hasMore = true
  
  while (hasMore) {
    const storiesResult = await db.collection('stories')
      .limit(batchSize)
      .skip(skip)
      .get()
    
    const stories = storiesResult.data
    
    if (stories.length === 0) {
      hasMore = false
      break
    }
    
    console.log(`\n处理第 ${skip + 1} - ${skip + stories.length} 个故事`)
    
    for (const story of stories) {
      try {
        // 构建更新数据
        const updateData = {
          // 音频相关字段
          has_audio: true, // 标记有音频支持
          audio_type: 'tts', // 音频类型：tts（语音合成）
          audio_source: 'cloud', // 音频来源：cloud（云端生成）
          
          // 音色选择（默认使用温柔女声）
          default_voice_style: 'zh_female_gentle',
          
          // 可用音色列表
          available_voices: [
            { id: 'zh_female_gentle', name: '温柔女声', gender: 'female' },
            { id: 'zh_female_sweet', name: '甜美童声', gender: 'female' },
            { id: 'zh_male_warm', name: '温暖男声', gender: 'male' },
            { id: 'zh_female_story', name: '故事姐姐', gender: 'female' }
          ],
          
          // 音频播放配置
          audio_config: {
            enable_speed_control: true, // 支持语速调节
            enable_pitch_control: false, // 不支持音调调节
            enable_volume_control: true, // 支持音量调节
            default_speed: 1.0, // 默认语速
            default_volume: 1.0 // 默认音量
          },
          
          // 更新时间戳
          updated_at: db.serverDate()
        }
        
        // 如果有 content 字段，估算音频时长
        if (story.content) {
          // 中文 TTS 大约每秒 3-4 个字
          const estimatedDuration = Math.ceil(story.content.length / 3.5)
          updateData.estimated_audio_duration = estimatedDuration
        }
        
        // 更新数据库
        await db.collection('stories').doc(story._id).update({
          data: updateData
        })
        
        console.log(`✅ ${story.title} 更新成功`)
        results.success++
        
      } catch (error) {
        console.error(`❌ ${story.title} 更新失败:`, error)
        results.failed++
      }
    }
    
    results.total += stories.length
    skip += batchSize
    
    // 添加延迟
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  
  console.log('\n========================================')
  console.log('📊 更新完成统计:')
  console.log('========================================')
  console.log(`📚 总计：${results.total} 个故事`)
  console.log(`✅ 成功：${results.success} 个`)
  console.log(`❌ 失败：${results.failed} 个`)
  console.log('========================================')
  
  return results
}

// 云函数入口
exports.main = async (event, context) => {
  try {
    const results = await updateStoriesWithAudioSupport()
    return {
      success: true,
      ...results
    }
  } catch (error) {
    console.error('更新故事数据失败:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

// 如果是本地运行，直接执行
if (require.main === module) {
  updateStoriesWithAudioSupport().catch(console.error)
}
