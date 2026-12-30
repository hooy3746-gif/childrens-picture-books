const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

/**
 * 验证昵称是否合法
 * @param {string} nickname - 昵称
 * @returns {object} 验证结果
 */
function validateNickname(nickname) {
  if (!nickname || typeof nickname !== 'string') {
    return { valid: false, error: '昵称为必填项' }
  }
  
  const trimmed = nickname.trim()
  if (trimmed.length < 2) {
    return { valid: false, error: '昵称长度至少为 2 个字符' }
  }
  
  if (trimmed.length > 20) {
    return { valid: false, error: '昵称长度不能超过 20 个字符' }
  }
  
  // 检查是否包含敏感词
  const sensitiveWords = ['管理员', '系统', '官方', '微信', '客服']
  for (const word of sensitiveWords) {
    if (trimmed.includes(word)) {
      return { valid: false, error: '昵称包含敏感词汇' }
    }
  }
  
  return { valid: true, value: trimmed }
}

/**
 * 验证头像 URL 是否合法
 * @param {string} avatarUrl - 头像 URL
 * @returns {object} 验证结果
 */
function validateAvatarUrl(avatarUrl) {
  if (!avatarUrl) {
    return { valid: true, value: '' }
  }
  
  if (typeof avatarUrl !== 'string') {
    return { valid: false, error: '头像 URL 格式错误' }
  }
  
  const trimmed = avatarUrl.trim()
  if (trimmed.length === 0) {
    return { valid: true, value: '' }
  }
  
  // 检查 URL 格式
  try {
    new URL(trimmed)
  } catch (err) {
    return { valid: false, error: '头像 URL 格式不正确' }
  }
  
  // 检查 URL 协议
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('cloud://')) {
    return { valid: false, error: '头像 URL 协议不支持' }
  }
  
  // 检查 URL 长度
  if (trimmed.length > 500) {
    return { valid: false, error: '头像 URL 长度超过限制' }
  }
  
  return { valid: true, value: trimmed }
}

/**
 * 更新用户信息到 users 集合
 * @param {string} userId - 用户 ID
 * @param {object} updateData - 更新数据
 * @returns {Promise<{success: boolean, updated: number, error?: string}>}
 */
async function updateUserInUsersCollection(userId, updateData) {
  const now = db.serverDate()
  
  try {
    const result = await db.collection('users')
      .where({ id: userId })
      .update({
        data: {
          ...updateData,
          updated_at: now
        }
      })
    
    const updatedCount = result.stats ? result.stats.updated : 0
    console.log('[云函数] users 集合更新原始结果:', JSON.stringify(result))
    console.log('[云函数] users 集合实际更新的记录数:', updatedCount)
    
    // 只要操作成功就视为成功（包括数据未变化的情况）
    return {
      success: true,
      updated: updatedCount,
      error: null
    }
  } catch (error) {
    console.error('[云函数] users 集合更新失败:', error)
    return {
      success: false,
      updated: 0,
      error: error.message
    }
  }
}

/**
 * 更新用户信息到 profiles 集合
 * @param {string} userId - 用户 ID
 * @param {object} updateData - 更新数据
 * @returns {Promise<{success: boolean, updated: number, error?: string}>}
 */
async function updateUserInProfilesCollection(userId, updateData) {
  const now = db.serverDate()
  
  try {
    const result = await db.collection('profiles')
      .where({ id: userId })
      .update({
        data: {
          ...updateData,
          updated_at: now
        }
      })
    
    const updatedCount = result.stats ? result.stats.updated : 0
    console.log('[云函数] profiles 集合更新原始结果:', JSON.stringify(result))
    console.log('[云函数] profiles 集合实际更新的记录数:', updatedCount)
    
    // 只要操作成功就视为成功（包括数据未变化的情况）
    return {
      success: true,
      updated: updatedCount,
      error: null
    }
  } catch (error) {
    console.error('[云函数] profiles 集合更新失败:', error)
    return {
      success: false,
      updated: 0,
      error: error.message
    }
  }
}

/**
 * 主入口：更新用户信息
 */
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const { userId, nickname, avatarUrl } = event || {}
  
  console.log('========================================')
  console.log('[更新用户信息] 收到请求')
  console.log('[更新用户信息] userId:', userId ? userId.substring(0, 15) + '...' : 'none')
  console.log('[更新用户信息] 昵称:', nickname || '未提供')
  console.log('[更新用户信息] 头像:', avatarUrl || '未提供')
  console.log('[更新用户信息] OPENID:', wxContext.OPENID)
  console.log('========================================')
  
  // 1. 验证用户身份
  if (!userId) {
    console.error('[更新用户信息] ❌ 缺少用户 ID 参数')
    return {
      success: false,
      error: '缺少用户 ID 参数',
      code: 'MISSING_USER_ID'
    }
  }
  
  // 2. 验证是否至少有一个字段需要更新
  if (!nickname && !avatarUrl) {
    console.error('[更新用户信息] ❌ 至少需要提供昵称或头像 URL 中的一个')
    return {
      success: false,
      error: '至少需要提供昵称或头像 URL 中的一个',
      code: 'NO_UPDATE_DATA'
    }
  }
  
  // 3. 数据验证
  const updateData = {}
  
  // 验证昵称
  if (nickname !== undefined) {
    const nicknameResult = validateNickname(nickname)
    if (!nicknameResult.valid) {
      console.error('[更新用户信息] ❌ 昵称验证失败:', nicknameResult.error)
      return {
        success: false,
        error: nicknameResult.error,
        code: 'INVALID_NICKNAME'
      }
    }
    updateData.nickname = nicknameResult.value
    console.log('[更新用户信息] ✅ 昵称验证通过:', updateData.nickname)
  }
  
  // 验证头像 URL
  if (avatarUrl !== undefined) {
    const avatarResult = validateAvatarUrl(avatarUrl)
    if (!avatarResult.valid) {
      console.error('[更新用户信息] ❌ 头像 URL 验证失败:', avatarResult.error)
      return {
        success: false,
        error: avatarResult.error,
        code: 'INVALID_AVATAR_URL'
      }
    }
    updateData.avatar_url = avatarResult.value
    if (avatarResult.value) {
      console.log('[更新用户信息] ✅ 头像 URL 验证通过')
    }
  }
  
  try {
    // 4. 检查用户是否存在
    console.log('[更新用户信息] 开始检查用户是否存在...')
    const userResult = await db.collection('users')
      .where({ id: userId })
      .limit(1)
      .get()
    
    if (userResult.data.length === 0) {
      console.error('[更新用户信息] ❌ 用户不存在:', userId)
      return {
        success: false,
        error: '用户不存在',
        code: 'USER_NOT_FOUND'
      }
    }
    
    const user = userResult.data[0]
    console.log('[更新用户信息] ✅ 用户存在:', userId)
    
    // 5. 权限验证：只能更新自己的信息
    // 注意：这里通过云函数自动获取的 OPENID 进行验证，确保安全性
    if (user.wechat_openid !== wxContext.OPENID) {
      console.error('[更新用户信息] ❌ 权限验证失败')
      console.error('[更新用户信息] userId:', userId)
      console.error('[更新用户信息] userOpenId:', user.wechat_openid)
      console.error('[更新用户信息] requestOpenId:', wxContext.OPENID)
      
      return {
        success: false,
        error: '无权修改其他用户信息',
        code: 'PERMISSION_DENIED'
      }
    }
    
    console.log('[更新用户信息] ✅ 权限验证通过')
    console.log('[更新用户信息] 开始同时更新 users 和 profiles 集合...')
    
    // 6. 同时更新 users 和 profiles 集合
    const [usersResult, profilesResult] = await Promise.all([
      updateUserInUsersCollection(userId, updateData),
      updateUserInProfilesCollection(userId, updateData)
    ])
    
    console.log('[云函数] users 集合更新结果:', JSON.stringify(usersResult))
    console.log('[云函数] profiles 集合更新结果:', JSON.stringify(profilesResult))
    
    // 检查更新结果 - 只要至少一个集合更新成功就算成功
    const anySuccess = usersResult.success || profilesResult.success
    const bothSuccess = usersResult.success && profilesResult.success
    
    if (anySuccess) {
      console.log('========================================')
      console.log('[更新用户信息] ✅✅✅ 更新成功！')
      console.log('[更新用户信息] userId:', userId)
      console.log('[更新用户信息] 更新字段:', Object.keys(updateData))
      console.log('[更新用户信息] 更新内容:', JSON.stringify(updateData))
      console.log('[更新用户信息] users 更新记录数:', usersResult.updated)
      console.log('[更新用户信息] profiles 更新记录数:', profilesResult.updated)
      console.log('[更新用户信息] 云数据库已同步更新')
      console.log('========================================')
      
      // 7. 返回成功结果
      return {
        success: true,
        data: {
          userId: userId,
          updatedFields: updateData,
          usersUpdated: usersResult.updated,
          profilesUpdated: profilesResult.updated,
          bothUpdated: bothSuccess
        },
        message: '用户信息更新成功'
      }
    } else {
      console.error('========================================')
      console.error('[更新用户信息] ❌❌ 更新失败！')
      console.error('[更新用户信息] 两个集合都没有更新成功')
      console.error('[更新用户信息] users 错误:', usersResult.error)
      console.error('[更新用户信息] profiles 错误:', profilesResult.error)
      console.error('========================================')
      
      return {
        success: false,
        error: '更新失败：云数据库未更新任何记录',
        code: 'NO_RECORDS_UPDATED',
        detail: {
          usersError: usersResult.error,
          profilesError: profilesResult.error
        }
      }
    }
    
  } catch (error) {
    console.error('========================================')
    console.error('[更新用户信息] ❌❌ 更新失败！')
    console.error('[更新用户信息] 错误信息:', error.message)
    console.error('[更新用户信息] 错误堆栈:', error.stack)
    console.error('========================================')
    return {
      success: false,
      error: '更新失败：' + error.message,
      code: 'UPDATE_ERROR',
      detail: error.message
    }
  }
}
