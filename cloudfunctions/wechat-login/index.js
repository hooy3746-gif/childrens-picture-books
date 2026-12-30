const cloud = require('wx-server-sdk')
const https = require('https')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

// 微信小程序配置
const WX_APPID = 'wxb7054504623a0b87'
const WX_SECRET = process.env.WX_SECRET || ''

// 微信 API 请求配置
const WX_API_TIMEOUT = 10000 // 10秒超时

/**
 * 通过微信 API 获取 openId 和 unionId
 * @param {string} code - 微信登录临时凭证
 * @returns {Promise<{openId: string, sessionKey: string, unionId: string|null}>}
 */
function getWxOpenId(code) {
  return new Promise((resolve, reject) => {
    const url = `https://api.weixin.qq.com/sns/jscode2session?appid=${WX_APPID}&secret=${WX_SECRET}&js_code=${code}&grant_type=authorization_code`
    
    const options = {
      timeout: WX_API_TIMEOUT
    }
    
    const req = https.get(url, options, (res) => {
      let data = ''
      
      res.on('data', (chunk) => {
        data += chunk
      })
      
      res.on('end', () => {
        try {
          const result = JSON.parse(data)
          if (result.errcode) {
            console.error('[微信API] 错误:', result.errcode, result.errmsg)
            reject(new Error('微信授权失败: ' + result.errmsg))
          } else if (!result.openid) {
            reject(new Error('未获取到 openId'))
          } else {
            resolve({
              openId: result.openid,
              sessionKey: result.session_key,
              unionId: result.unionid || null
            })
          }
        } catch (err) {
          reject(new Error('解析微信API响应失败: ' + err.message))
        }
      })
    })
    
    req.on('error', (err) => {
      reject(new Error('网络请求失败: ' + err.message))
    })
    
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('微信API请求超时'))
    })
  })
}

/**
 * 重试函数
 * @param {Function} fn - 要重试的函数
 * @param {number} maxRetries - 最大重试次数
 * @param {number} delay - 重试延迟（毫秒）
 * @returns {Promise<any>}
 */
async function retry(fn, maxRetries = 3, delay = 1000) {
  let lastError
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn()
    } catch (err) {
      lastError = err
      console.warn(`[重试] 第 ${i + 1} 次尝试失败:`, err.message)
      if (i < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, delay * (i + 1)))
      }
    }
  }
  throw lastError
}

/**
 * 通过 UnionID 查找用户（跨设备统一识别）
 * @param {string} unionId - 微信开放平台唯一标识
 * @returns {Promise<object|null>}
 */
async function findUserByUnionId(unionId) {
  const result = await db.collection('users')
    .where({ wechat_unionid: unionId })
    .limit(1)
    .get()
  
  return result.data.length > 0 ? result.data[0] : null
}

/**
 * 通过 OpenID 查找用户
 * @param {string} openId - 微信小程序唯一标识
 * @returns {Promise<object|null>}
 */
async function findUserByOpenId(openId) {
  const result = await db.collection('users')
    .where({ wechat_openid: openId })
    .limit(1)
    .get()
  
  return result.data.length > 0 ? result.data[0] : null
}

/**
 * 关联 OpenID 到已有 UnionID 用户账号
 * 处理跨设备登录场景：同一微信号在不同设备登录
 * @param {object} user - 已存在的用户对象
 * @param {string} openId - 新的 OpenID
 * @returns {Promise<void>}
 */
async function associateOpenIdToUser(user, openId) {
  // 检查该 openId 是否已关联其他账号
  const existingUser = await findUserByOpenId(openId)
  if (existingUser && existingUser.id !== user.id) {
    console.warn('[关联冲突] OpenID已关联其他账号:', {
      openId: openId.substring(0, 10) + '...',
      existingUserId: existingUser.id,
      targetUserId: user.id
    })
    
    // 冲突解决：优先使用 UnionID 关联的账号，将新设备的 openId 关联到该账号
    await db.collection('users')
      .where({ id: existingUser.id })
      .update({
        data: {
          wechat_openid: null,
          openid_migration_to: user.id,
          updated_at: db.serverDate()
        }
      })
    
    console.log('[冲突解决] 已将OpenID从', existingUser.id, '迁移到', user.id)
  }
  
  // 将新的 openId 关联到用户
  await db.collection('users')
    .where({ id: user.id })
    .update({
      data: {
        wechat_openid: openId,
        last_login_openid: openId,
        login_devices: _.push({
          openId: openId,
          loginAt: new Date(),
          userAgent: 'wechat-miniprogram'
        }),
        updated_at: db.serverDate()
      }
    })
}

/**
 * 更新用户登录信息
 * @param {string} userId - 用户ID
 * @param {object} updateData - 更新数据
 * @returns {Promise<void>}
 */
async function updateUserLoginInfo(userId, updateData) {
  await db.collection('users')
    .where({ id: userId })
    .update({
      data: {
        ...updateData,
        last_login_at: db.serverDate(),
        login_count: _.inc(1),
        updated_at: db.serverDate()
      }
    })
}

/**
 * 创建新用户
 * @param {string} userId - 用户ID
 * @param {string} openId - 微信OpenID
 * @param {string|null} unionId - 微信UnionID
 * @returns {Promise<void>}
 */
async function createNewUser(userId, openId, unionId) {
  const now = db.serverDate()
  
  await db.collection('users').add({
    data: {
      id: userId,
      wechat_openid: openId,
      wechat_unionid: unionId,
      nickname: '微信用户',
      avatar_url: '',
      gender: 'unknown',
      language: null,
      city: null,
      province: null,
      country: null,
      login_count: 1,
      login_devices: [{
        openId: openId,
        loginAt: now,
        userAgent: 'wechat-miniprogram'
      }],
      created_at: now,
      updated_at: now,
      last_login_at: now
    }
  })

  // 同时创建 profile 记录
  await db.collection('profiles').add({
    data: {
      id: userId,
      phone: null,
      email: null,
      nickname: '微信用户',
      gender: null,
      avatar_url: '',
      role: 'user',
      created_at: now,
      updated_at: now
    }
  })
}

/**
 * 主入口：微信登录云函数
 * 实现基于UnionID的跨设备统一登录
 */
exports.main = async (event, context) => {
  const { code, userInfo } = event || {}

  if (!code) {
    return {
      success: false,
      error: '缺少微信登录 code 参数',
      code: 'MISSING_CODE'
    }
  }

  try {
    console.log('[登录] 开始登录流程...')
    
    // 1. 获取微信 openId 和 unionId（带重试）
    let wxResult
    try {
      wxResult = await retry(() => getWxOpenId(code), 3, 1000)
    } catch (err) {
      console.error('[登录] 微信API调用失败:', err.message)
      return {
        success: false,
        error: '微信授权失败，请检查网络连接后重试',
        code: 'WX_API_ERROR',
        detail: err.message
      }
    }
    
    const openId = wxResult.openId
    const unionId = wxResult.unionId
    
    console.log('[登录] 获取到 OpenID:', openId ? openId.substring(0, 10) + '...' : 'none')
    console.log('[登录] 获取到 UnionID:', unionId ? unionId.substring(0, 10) + '...' : 'none')

    if (!openId) {
      return {
        success: false,
        error: '无法获取微信标识',
        code: 'NO_OPENID'
      }
    }

    let userId
    let isNewUser = false
    let user = null

    // 2. 优先使用 UnionID 查找用户（跨设备统一识别）
    if (unionId) {
      console.log('[登录] 使用 UnionID 查找用户...')
      user = await findUserByUnionId(unionId)
      
      if (user) {
        // UnionID 用户存在：关联新设备的 openId
        console.log('[登录] UnionID用户存在:', user.id)
        userId = user.id
        
        // 关联新设备的 openId
        await associateOpenIdToUser(user, openId)
        
        // 更新登录信息
        await updateUserLoginInfo(userId, {
          last_unionid_login_at: db.serverDate()
        })
      }
    }

    // 3. 如果 UnionID 未找到用户，尝试使用 OpenID 查找
    if (!user) {
      console.log('[登录] 使用 OpenID 查找用户...')
      user = await findUserByOpenId(openId)
      
      if (user) {
        console.log('[登录] OpenID用户存在:', user.id)
        userId = user.id
        
        // 如果用户有 UnionID 但本次未获取到，记录日志
        if (user.wechat_unionid && !unionId) {
          console.warn('[登录] 用户有UnionID但本次未获取到，可能存在授权问题')
        }
        
        // 更新 UnionID（如果本次获取到了）
        if (unionId && !user.wechat_unionid) {
          await db.collection('users')
            .where({ id: userId })
            .update({
              data: {
                wechat_unionid: unionId,
                updated_at: db.serverDate()
              }
            })
        }
        
        // 更新登录信息
        await updateUserLoginInfo(userId, {})
      }
    }

    // 4. 如果用户不存在，创建新用户
    if (!user) {
      console.log('[登录] 用户不存在，创建新用户...')
      isNewUser = true
      userId = 'user_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8)
      
      await createNewUser(userId, openId, unionId)
      console.log('[登录] 新用户创建成功:', userId)
    }

    console.log('[登录] 登录成功，userId:', userId, 'isNewUser:', isNewUser)

    // 5. 返回登录结果
    return {
      success: true,
      data: {
        userId: userId,
        openId: openId,
        unionId: unionId || null,
        isNewUser: isNewUser,
        userInfo: {
          nickname: user ? (user.nickname || '微信用户') : '微信用户',
          avatarUrl: user ? (user.avatar_url || '') : '',
          gender: user ? (user.gender || 'unknown') : 'unknown'
        },
        loginTime: new Date().toISOString()
      },
      message: '登录成功'
    }
  } catch (error) {
    console.error('[登录] 登录流程异常:', error)
    return {
      success: false,
      error: '登录失败，请稍后重试',
      code: 'LOGIN_ERROR',
      detail: error.message
    }
  }
}
