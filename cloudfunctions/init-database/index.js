const cloud = require('wx-server-sdk')
const fs = require('fs')
const path = require('path')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

const COLLECTIONS = [
  'users',
  'stories',
  'profiles',
  'ai_generated_stories',
  'ai_image_assets',
  'ai_image_jobs',
  'story_pages',
  'story_branches',
  'story_questions',
  'story_answers',
  'user_answers',
  'user_story_choices',
  'user_preferences',
  'favorites',
  'reading_reports',
  'achievements',
  'voice_profiles',
  'voice_invitations',
  'family_voice_invitations',
  'family_voice_recordings',
  'story_sound_effects',
  'ai_conversations',
  'ai_messages',
  'content_reports',
  'analytics',
  'eco_stats',
  'eco_achievements',
  'eco_reading_stats',
  'eco_reading_daily',
  'daily_checkins',
  'ai_video_jobs',
  'robot_commands',
  'ability_reports',
  'user_achievements',
  'reading_history'
]

async function createCollection(name) {
  try {
    const collections = await db.listCollections()
    const exists = collections.data.some(c => c.name === name)
    
    if (exists) {
      console.log(`✅ 集合 [${name}] 已存在`)
      return true
    }
    
    await db.createCollection(name)
    console.log(`✅ 集合 [${name}] 创建成功`)
    return true
  } catch (error) {
    console.error(`❌ 创建集合 [${name}] 失败:`, error)
    return false
  }
}

async function importStories() {
  console.log('\n===== 开始导入故事数据 =====')
  
  try {
    const storiesPath = path.join(__dirname, '../import-data/stories-with-stable-images.json')
    
    if (!fs.existsSync(storiesPath)) {
      console.log('⚠️  故事数据文件不存在，跳过导入')
      return
    }
    
    const data = fs.readFileSync(storiesPath, 'utf-8')
    const stories = data.split('\n').filter(line => line.trim()).map(line => JSON.parse(line))
    
    console.log(`读取到 ${stories.length} 个故事`)
    
    const batchSize = 50
    let successCount = 0
    let failCount = 0
    
    for (let i = 0; i < stories.length; i += batchSize) {
      const batch = stories.slice(i, i + batchSize)
      
      for (const story of batch) {
        try {
          await db.collection('stories').add({
            data: story
          })
          successCount++
        } catch (error) {
          console.error(`导入故事 [${story.id}] 失败:`, error.message)
          failCount++
        }
      }
      
      console.log(`已导入 ${i + batch.length}/${stories.length} 个故事...`)
      
      if (i + batchSize < stories.length) {
        await new Promise(resolve => setTimeout(resolve, 500))
      }
    }
    
    console.log(`✅ 故事导入完成：成功 ${successCount} 个，失败 ${failCount} 个`)
  } catch (error) {
    console.error('❌ 导入故事数据失败:', error)
  }
}

async function createIndexes() {
  console.log('\n===== 开始创建索引 =====')
  
  try {
    console.log('\n创建 users 集合索引...')
    await db.collection('users').createIndex({
      name: 'wechat_openid_index',
      fields: { wechat_openid: 1 },
      unique: true
    })
    console.log('✅ users.wechat_openid 索引创建成功')
    
    console.log('\n创建 stories 集合索引...')
    await db.collection('stories').createIndex({
      name: 'created_at_index',
      fields: { created_at: -1 }
    })
    console.log('✅ stories.created_at 索引创建成功')
    
    await db.collection('stories').createIndex({
      name: 'story_type_index',
      fields: { story_type: 1 }
    })
    console.log('✅ stories.story_type 索引创建成功')

    console.log('\n创建 ai_image_assets 集合索引...')
    await db.collection('ai_image_assets').createIndex({
      name: 'user_id_index',
      fields: { user_id: 1, created_at: -1 }
    })
    console.log('✅ ai_image_assets.user_id 索引创建成功')

    await db.collection('ai_image_assets').createIndex({
      name: 'file_id_index',
      fields: { file_id: 1 }
    })
    console.log('✅ ai_image_assets.file_id 索引创建成功')

    console.log('\n创建 ai_image_jobs 集合索引...')
    await db.collection('ai_image_jobs').createIndex({
      name: 'job_id_index',
      fields: { id: 1 }
    })
    console.log('✅ ai_image_jobs.id 索引创建成功')

    await db.collection('ai_image_jobs').createIndex({
      name: 'job_status_index',
      fields: { status: 1, created_at: -1 }
    })
    console.log('✅ ai_image_jobs.status 索引创建成功')
    
    console.log('\n===== 索引创建完成 =====')
  } catch (error) {
    console.log('⚠️  索引创建可能已存在或失败:', error.message)
  }
}

exports.main = async (event, context) => {
  console.log('===== 微信云开发数据库初始化开始 =====\n')
  
  let successCount = 0
  let failCount = 0
  
  for (const collection of COLLECTIONS) {
    const success = await createCollection(collection)
    if (success) {
      successCount++
    } else {
      failCount++
    }
  }
  
  console.log(`\n===== 集合创建完成 =====`)
  console.log(`成功：${successCount} 个`)
  console.log(`失败：${failCount} 个`)
  
  await createIndexes()
  
  if (event.importStories !== false) {
    await importStories()
  }
  
  console.log('\n===== 数据库初始化完成 =====')
  
  return {
    success: true,
    message: '数据库初始化成功',
    collections: {
      success: successCount,
      fail: failCount
    }
  }
}
