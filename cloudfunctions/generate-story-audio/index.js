/**
 * 为故事批量生成 MiMo TTS 音频并更新数据库
 * 通过 wcode-proxy 云函数调用小米 MiMo-V2.5-TTS 语音合成服务
 */

const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const MIMO_VOICES = [
  { id: '冰糖', name: '冰糖', gender: 'female', age: 'adult' },
  { id: '茉莉', name: '茉莉', gender: 'female', age: 'young' },
  { id: '苏打', name: '苏打', gender: 'male', age: 'adult' },
  { id: '白桦', name: '白桦', gender: 'male', age: 'adult' },
  { id: 'Mia', name: 'Mia', gender: 'female', age: 'adult' },
  { id: 'Chloe', name: 'Chloe', gender: 'female', age: 'young' }
]

async function generateAudio(text, voiceId) {
  try {
    console.log('MiMo TTS 生成音频...', { textLength: text.length, voice: voiceId })

    const result = await cloud.callFunction({
      name: 'wcode-proxy',
      data: {
        action: 'textToAudio',
        data: {
          text: text,
          timbre: voiceId || '冰糖',
          saveToCloud: true,
          cacheKey: `story_${voiceId}_${Buffer.from(text.substring(0, 50)).toString('base64').substring(0, 30)}_${text.length}`
        }
      }
    })

    if (result.result && result.result.success && result.result.data) {
      const data = result.result.data
      if (data.status === 'success' && data.result && data.result.audio_file_temp_url) {
        console.log('音频生成成功:', data.result.audio_file_temp_url)
        return {
          audioUrl: data.result.audio_file_temp_url,
          cloudPath: data.result.audio_file_cloud_path || null
        }
      }
    }

    const errorMsg = (result.result && result.result.error) || 'TTS 服务返回数据格式不正确'
    throw new Error(errorMsg)
  } catch (error) {
    console.error('生成音频失败:', error)
    throw error
  }
}

async function generateAudioInChunks(text, voiceId) {
  if (text.length < 500) {
    return await generateAudio(text, voiceId)
  }

  const chunks = splitTextIntoChunks(text, 500)
  console.log(`长文本分段生成: ${chunks.length} 段`)

  for (let i = 0; i < chunks.length; i++) {
    console.log(`正在生成第 ${i + 1}/${chunks.length} 段音频`)
    const result = await generateAudio(chunks[i], voiceId)
    if (i < chunks.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 500))
    }
    if (i === 0) {
      return result
    }
  }

  return await generateAudio(chunks[0], voiceId)
}

function splitTextIntoChunks(text, maxLength) {
  const chunks = []
  let start = 0

  while (start < text.length) {
    let end = Math.min(start + maxLength, text.length)

    if (end < text.length) {
      const lastPeriod = text.lastIndexOf('。', end)
      const lastExclamation = text.lastIndexOf('！', end)
      const lastQuestion = text.lastIndexOf('？', end)
      const lastBreak = Math.max(lastPeriod, lastExclamation, lastQuestion)

      if (lastBreak > start) {
        end = lastBreak + 1
      }
    }

    chunks.push(text.slice(start, end))
    start = end
  }

  return chunks
}

async function batchGenerateAudio() {
  console.log('========================================')
  console.log('开始为故事批量生成 MiMo TTS 音频')
  console.log('========================================')

  const results = {
    success: 0,
    failed: 0,
    skipped: 0,
    errors: []
  }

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
        if (story.audio_url) {
          console.log(`跳过 ${story.title}（已有音频）`)
          results.skipped++
          continue
        }

        if (!story.content) {
          console.log(`跳过 ${story.title}（无内容）`)
          results.skipped++
          continue
        }

        console.log(`正在为 ${story.title} 生成音频...`)

        let voiceId = '冰糖'
        if (story.theme && story.theme.includes('童话')) {
          voiceId = '茉莉'
        } else if (story.theme && story.theme.includes('寓言')) {
          voiceId = '白桦'
        } else if (story.age_group && story.age_group.includes('0-3')) {
          voiceId = '冰糖'
        }

        const audioResult = await generateAudioInChunks(story.content, voiceId)

        await db.collection('stories').doc(story._id).update({
          data: {
            audio_url: audioResult.audioUrl,
            voice_style: voiceId,
            audio_duration: Math.ceil(story.content.length / 10),
            updated_at: db.serverDate()
          }
        })

        console.log(`✅ ${story.title} 音频生成成功`)
        results.success++

        await new Promise(resolve => setTimeout(resolve, 1000))

      } catch (error) {
        console.error(`❌ ${story.title} 音频生成失败:`, error)
        results.failed++
        results.errors.push({
          storyId: story.id,
          title: story.title,
          error: error.message
        })
      }
    }

    skip += batchSize
  }

  console.log('\n========================================')
  console.log('音频生成完成统计:')
  console.log(`✅ 成功：${results.success} 个`)
  console.log(`❌ 失败：${results.failed} 个`)
  console.log(`⏭️  跳过：${results.skipped} 个`)
  console.log('========================================')

  if (results.errors.length > 0) {
    console.log('\n失败列表:')
    results.errors.forEach((error, index) => {
      console.log(`${index + 1}. ${error.title}: ${error.error}`)
    })
  }

  return results
}

exports.main = async (event, context) => {
  try {
    const results = await batchGenerateAudio()
    return {
      success: true,
      ...results
    }
  } catch (error) {
    console.error('批量生成音频失败:', error)
    return {
      success: false,
      error: error.message
    }
  }
}
