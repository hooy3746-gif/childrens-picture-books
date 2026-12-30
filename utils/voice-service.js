var CLOUD_FUNCTION_NAME = 'ai-proxy'

var TTS_POLL_INTERVAL_MS = 3000
var TTS_MAX_POLL_ATTEMPTS = 60

var TTS_DEFAULT_CONFIG = {
  model: 'mimo-v2.5-tts',
  file_format: 'wav',
  timbre: '冰糖',
  voiceStyle: '用自然流畅的语调朗读以下文本'
}

var VOICE_CLONE_CONFIG = {
  maxDuration: 120,
  minDuration: 5,
  recommendedDuration: 15,
  supportedFormats: ['mp3', 'wav', 'm4a'],
  maxFileSizeMB: 10
}

var ERROR_CATEGORIES = {
  NETWORK: 'NETWORK',
  VALIDATION: 'VALIDATION',
  AUTH: 'AUTH',
  SERVICE: 'SERVICE',
  RATE_LIMIT: 'RATE_LIMIT',
  TIMEOUT: 'TIMEOUT',
  UNKNOWN: 'UNKNOWN'
}

function categorizeError(err) {
  if (!err) return ERROR_CATEGORIES.UNKNOWN

  var msg = ''
  if (typeof err === 'string') {
    msg = err
  } else if (err.message) {
    msg = err.message
  } else if (err.errMsg) {
    msg = err.errMsg
  }

  if (msg.indexOf('timeout') >= 0 || msg.indexOf('TIMEOUT') >= 0) return ERROR_CATEGORIES.TIMEOUT
  if (msg.indexOf('auth') >= 0 || msg.indexOf('AUTH') >= 0 || msg.indexOf('401') >= 0 || msg.indexOf('403') >= 0) return ERROR_CATEGORIES.AUTH
  if (msg.indexOf('429') >= 0 || msg.indexOf('rate') >= 0 || msg.indexOf('limit') >= 0) return ERROR_CATEGORIES.RATE_LIMIT
  if (msg.indexOf('VALIDATION') >= 0 || msg.indexOf('参数') >= 0 || msg.indexOf('不合法') >= 0) return ERROR_CATEGORIES.VALIDATION
  if (msg.indexOf('fail') >= 0 || msg.indexOf('error') >= 0 || msg.indexOf('SERVICE') >= 0) return ERROR_CATEGORIES.SERVICE
  if (msg.indexOf('network') >= 0 || msg.indexOf('Network') >= 0 || msg.indexOf('ENOTFOUND') >= 0) return ERROR_CATEGORIES.NETWORK

  return ERROR_CATEGORIES.UNKNOWN
}

function getRetryDelay(attempt) {
  var base = 1000
  var jitter = Math.floor(Math.random() * 500)
  return Math.min(base * Math.pow(2, attempt) + jitter, 8000)
}

function getUserFriendlyErrorMessage(err, category) {
  category = category || categorizeError(err)

  switch (category) {
    case ERROR_CATEGORIES.AUTH:
      return '语音服务认证失败，请联系管理员检查 API 配置'
    case ERROR_CATEGORIES.RATE_LIMIT:
      return '语音服务繁忙，请稍后重试'
    case ERROR_CATEGORIES.TIMEOUT:
      return '语音合成超时，文本可能过长，建议缩短文本后重试'
    case ERROR_CATEGORIES.VALIDATION:
      return '输入参数有误，请检查文本内容和音频格式'
    case ERROR_CATEGORIES.NETWORK:
      return '网络连接异常，请检查网络后重试'
    case ERROR_CATEGORIES.SERVICE:
      return '语音合成服务暂不可用，请稍后重试'
    default:
      return '语音合成失败，请重试'
  }
}

function submitAndPollTts(ttsData) {
  return new Promise(function(resolve, reject) {
    var submitData = {
      action: 'submitTtsJob',
      data: ttsData
    }

    wx.cloud.callFunction({
      name: CLOUD_FUNCTION_NAME,
      data: submitData,
      success: function(res) {
        var body = (res && res.result) || {}
        if (body.success && body.data && body.data.jobId) {
          pollJobResult(body.data.jobId, resolve, reject)
        } else {
          var errMsg = (body.error) || '提交 TTS 异步任务失败'
          reject(new Error(errMsg))
        }
      },
      fail: function(err) {
        reject(new Error('云函数调用失败: ' + (err.errMsg || '未知错误')))
      }
    })
  })
}

function pollJobResult(jobId, resolve, reject) {
  var attempts = 0

  function poll() {
    if (attempts >= TTS_MAX_POLL_ATTEMPTS) {
      reject(new Error('TTS 任务超时，请稍后重试'))
      return
    }

    wx.cloud.callFunction({
      name: CLOUD_FUNCTION_NAME,
      data: {
        action: 'getTtsJobResult',
        data: { jobId: jobId }
      },
      success: function(res) {
        var body = (res && res.result) || {}
        if (body.success && body.data) {
          var jobResult = body.data
          if (jobResult.status === 'completed' && jobResult.result) {
            resolve(jobResult.result)
          } else if (jobResult.status === 'failed') {
            reject(new Error(jobResult.error || 'TTS 任务失败'))
          } else {
            attempts++
            setTimeout(poll, TTS_POLL_INTERVAL_MS)
          }
        } else {
          reject(new Error('查询 TTS 任务状态失败: ' + (body.error || '')))
        }
      },
      fail: function(err) {
        reject(new Error('云函数调用失败: ' + (err.errMsg || '未知错误')))
      }
    })
  }

  setTimeout(poll, TTS_POLL_INTERVAL_MS)
}

function synthesizeVoice(text, options, callback) {
  var opts = options || {}
  var config = {
    text: text,
    model: opts.model || TTS_DEFAULT_CONFIG.model,
    file_format: opts.file_format || TTS_DEFAULT_CONFIG.file_format,
    timbre: opts.timbre || opts.voice || TTS_DEFAULT_CONFIG.timbre,
    voiceStyle: opts.voiceStyle || opts.stylePrompt || TTS_DEFAULT_CONFIG.voiceStyle,
    cacheKey: opts.cacheKey || null,
    saveToCloud: opts.saveToCloud !== false,
    userId: opts.userId || wx.getStorageSync('userId') || 'guest',
    stream: !!opts.stream
  }

  if (!config.text || config.text.trim().length === 0) {
    console.warn('[voice-service] synthesizeVoice: 文本为空')
    if (callback) {
      callback({ success: false, error: '文本内容为空', errorCode: 'EMPTY_TEXT' })
    }
    return
  }

  var MAX_SYNC_TEXT_LENGTH = 500
  if (config.text.length > MAX_SYNC_TEXT_LENGTH && !opts.forceSync) {
    console.log('[voice-service] 文本较长 (' + config.text.length + ')，使用异步任务模式')
    synthesizeVoiceAsync(text, opts, callback)
    return
  }

  executeWithRetry(config, 0)
    .then(function(result) {
      if (callback) callback({ success: true, result: result })
    })
    .catch(function(err) {
      console.error('[voice-service] synthesizeVoice 失败:', err.message)
      if (callback) {
        var category = categorizeError(err)
        callback({
          success: false,
          error: getUserFriendlyErrorMessage(err, category),
          errorCode: 'TTS_' + category,
          errorCategory: category,
          technicalError: err.message
        })
      }
    })
}

function executeWithRetry(config, attempt) {
  return callTtsCloudFunction(config).catch(function(err) {
    var maxRetries = 2
    if (attempt >= maxRetries) throw err

    var category = categorizeError(err)
    if (category === ERROR_CATEGORIES.RATE_LIMIT || category === ERROR_CATEGORIES.TIMEOUT || category === ERROR_CATEGORIES.SERVICE) {
      var delay = getRetryDelay(attempt)
      console.log('[voice-service] 第 ' + (attempt + 1) + ' 次重试，等待 ' + delay + 'ms')
      return new Promise(function(resolve) {
        setTimeout(function() {
          resolve(executeWithRetry(config, attempt + 1))
        }, delay)
      })
    }

    throw err
  })
}

function callTtsCloudFunction(config) {
  return new Promise(function(resolve, reject) {
    wx.cloud.callFunction({
      name: CLOUD_FUNCTION_NAME,
      data: {
        action: 'textToAudio',
        data: config
      },
      success: function(res) {
        var body = (res && res.result) || {}
        if (!body || Object.keys(body).length === 0) {
          reject(new Error('云函数返回空响应'))
          return
        }

        if (body.success) {
          var data = body.data || {}
          if (data.status === 'success' && data.result) {
            resolve(data.result)
          } else {
            reject(new Error('语音合成失败: ' + (data.error_message || (data.result && data.result.error) || '未知错误')))
          }
        } else {
          reject(new Error(body.error || body.errorMessage || '语音合成服务异常'))
        }
      },
      fail: function(err) {
        reject(new Error('云函数调用失败: ' + (err.errMsg || '未知错误')))
      }
    })
  })
}

function synthesizeVoiceAsync(text, options, callback) {
  var opts = options || {}
  var asyncConfig = {
    text: text,
    model: opts.model || TTS_DEFAULT_CONFIG.model,
    file_format: opts.file_format || TTS_DEFAULT_CONFIG.file_format,
    timbre: opts.timbre || opts.voice || TTS_DEFAULT_CONFIG.timbre,
    voiceStyle: opts.voiceStyle || opts.stylePrompt || TTS_DEFAULT_CONFIG.voiceStyle,
    cacheKey: opts.cacheKey || null,
    saveToCloud: true,
    userId: opts.userId || wx.getStorageSync('userId') || 'guest'
  }

  submitAndPollTts(asyncConfig)
    .then(function(result) {
      if (callback) callback({ success: true, result: result })
    })
    .catch(function(err) {
      console.error('[voice-service] synthesizeVoiceAsync 失败:', err.message)
      if (callback) {
        var category = categorizeError(err)
        callback({
          success: false,
          error: getUserFriendlyErrorMessage(err, category),
          errorCode: 'TTS_ASYNC_' + category,
          errorCategory: category,
          technicalError: err.message
        })
      }
    })
}

/**
 * 从 TTS 结果中提取可播放的音频地址
 */
function extractAudioUrl(result) {
  if (!result) return ''
  return result.audio_file_cloud_url || result.audio_file_temp_url || ''
}

/**
 * 声音克隆合成（MiMo VoiceClone：mimo-v2.5-tts-voiceclone）
 * 文档：https://mimo.mi.com/models/zh-CN/mimo-v2.5-tts-voiceclone
 * 参考音频以 Data URI 放在 audio.voice，朗读文本放在 assistant 消息中（云端按文档组装请求）
 *
 * 支持两种调用方式：
 *   synthesizeWithClone({ text, cloneAudioFileID, saveToCloud, userId, voiceStyle }) -> Promise
 *   synthesizeWithClone(text, cloneAudioFileID, options, callback) -> Promise
 *
 * 返回：{ success, result, audioUrl, fromClone }
 */
function synthesizeWithClone(textOrParams, cloneAudioFileID, options, callback) {
  var params
  var cb = null

  if (textOrParams && typeof textOrParams === 'object') {
    params = textOrParams
    cb = typeof cloneAudioFileID === 'function' ? cloneAudioFileID : (typeof options === 'function' ? options : null)
  } else {
    params = Object.assign({}, options || {}, { text: textOrParams, cloneAudioFileID: cloneAudioFileID })
    cb = typeof callback === 'function' ? callback : null
  }

  var text = params.text || ''
  var sampleId = params.cloneAudioFileID || params.cloneAudioId || ''
  var opts = params || {}

  function rejectWith(message, code) {
    var res = { success: false, error: message, errorCode: code || 'CLONE_TTS_ERROR', fromClone: true }
    if (cb) cb(res)
    return Promise.reject(new Error(message))
  }

  if (!sampleId) {
    return rejectWith('缺少克隆音频样本', 'MISSING_CLONE_AUDIO')
  }

  if (!text || text.trim().length === 0) {
    return rejectWith('缺少合成文本', 'MISSING_TEXT')
  }

  var cloneConfig = {
    text: text,
    model: 'mimo-v2.5-tts-voiceclone',
    file_format: opts.file_format || TTS_DEFAULT_CONFIG.file_format,
    voiceStyle: opts.voiceStyle || '请用与参考音频相同的音色和语气朗读以下文本',
    cloneAudioFileID: sampleId,
    cacheKey: opts.cacheKey || null,
    saveToCloud: opts.saveToCloud !== false,
    userId: opts.userId || wx.getStorageSync('userId') || 'guest'
  }

  console.log('[voice-service] 开始声音克隆合成，文本长度:', text.length, ', cloneAudio:', sampleId)

  var task = text.length > 500 && !opts.forceSync
    ? submitAndPollTts(Object.assign({}, cloneConfig, { saveToCloud: true }))
    : callTtsCloudFunction(cloneConfig)

  return task.then(function(result) {
    var res = { success: true, result: result, audioUrl: extractAudioUrl(result), fromClone: true }
    if (cb) cb(res)
    return res
  }).catch(function(err) {
    console.error('[voice-service] synthesizeWithClone 失败:', err.message)
    var category = categorizeError(err)
    var res = {
      success: false,
      error: getUserFriendlyErrorMessage(err, category),
      errorCode: 'CLONE_TTS_' + category,
      errorCategory: category,
      technicalError: err.message,
      fromClone: true
    }
    if (cb) cb(res)
    return Promise.reject(new Error(res.error))
  })
}

/**
 * 兼容旧调用：异步克隆（文本较长时走异步任务）
 */
function synthesizeCloneAsync(text, cloneAudioFileID, options, callback) {
  return synthesizeWithClone(text, cloneAudioFileID, Object.assign({}, options || {}), callback)
}

/**
 * AI 音色设计（MiMo VoiceDesign：mimo-v2.5-tts-voicedesign）
 * 文档：https://mimo.mi.com/models/zh-CN/mimo-v2.5-tts-voicedesign
 * 无需参考音频：messages 的 user 为音色描述，assistant 为要朗读的文本
 *
 * 用法：
 *   synthesizeVoiceDesign({ description, text, userId, saveToCloud }) -> Promise
 *   synthesizeVoiceDesign(description, text, options, callback) -> Promise
 */
function synthesizeVoiceDesign(descriptionOrParams, text, options, callback) {
  var desc, txt, opts, cb
  if (descriptionOrParams && typeof descriptionOrParams === 'object') {
    desc = descriptionOrParams.description || descriptionOrParams.desc || ''
    txt = descriptionOrParams.text || ''
    opts = descriptionOrParams
    cb = typeof text === 'function' ? text : null
  } else {
    desc = descriptionOrParams
    txt = text
    opts = options || {}
    cb = typeof callback === 'function' ? callback : null
  }

  if (!desc || String(desc).trim().length === 0) {
    var msg = '请先描述你想要的声音'
    if (cb) cb({ success: false, error: msg, errorCode: 'MISSING_VOICE_DESCRIPTION' })
    return Promise.reject(new Error(msg))
  }

  var designText = String(txt || '').trim() || '小朋友你好呀，今天我们来听一个好听的故事吧。'

  var designConfig = {
    text: designText,
    model: 'mimo-v2.5-tts-voicedesign',
    file_format: opts.file_format || 'wav',
    voiceStyle: String(desc).trim(),
    cacheKey: opts.cacheKey || null,
    saveToCloud: opts.saveToCloud !== false,
    userId: opts.userId || wx.getStorageSync('userId') || 'guest'
  }

  console.log('[voice-service] 开始 AI 音色设计，描述:', designConfig.voiceStyle.substring(0, 40))

  return callTtsCloudFunction(designConfig).then(function(result) {
    var res = {
      success: true,
      result: result,
      audioUrl: extractAudioUrl(result),
      description: designConfig.voiceStyle,
      text: designText
    }
    if (cb) cb(res)
    return res
  }).catch(function(err) {
    console.error('[voice-service] AI 音色设计失败:', err.message)
    var category = categorizeError(err)
    var res = {
      success: false,
      error: getUserFriendlyErrorMessage(err, category),
      errorCode: 'VOICE_DESIGN_' + category,
      errorCategory: category,
      technicalError: err.message
    }
    if (cb) cb(res)
    return Promise.reject(new Error(res.error))
  })
}

/**
 * 音色设计预设（家长中心快捷选择）
 */
function getVoiceDesignPresets() {
  return [
    { id: 'kindergarten', name: '幼儿园老师', emoji: '/assets/icons/1f469-200d-1f3eb.png', description: '一位温柔甜美的年轻女性，像幼儿园老师一样亲切，普通话标准，语速适中，声音清澈明亮。' },
    { id: 'grandpa', name: '讲故事爷爷', emoji: '/assets/icons/1f474.png', description: '一位年迈的老先生，说带北方口音的普通话，语速缓慢而沉稳，嗓音略带沙哑和沧桑感，仿佛一位饱经风霜的老爷爷在讲故事，充满岁月的智慧。' },
    { id: 'mom', name: '温柔妈妈', emoji: '/assets/icons/1f469.png', description: '一位温柔的年轻妈妈，声音柔和细腻，语速稍慢，带着满满的爱意，适合睡前故事。' },
    { id: 'sunny-boy', name: '阳光哥哥', emoji: '/assets/icons/1f9d1.png', description: '一位阳光开朗的年轻男声，普通话标准，语速明快，充满活力，像邻家大哥哥一样亲切。' },
    { id: 'narrator', name: '纪录片旁白', emoji: '/assets/icons/1f399.png', description: '一位中年男性，说标准普通话，嗓音低沉有磁性，带有轻微的沙哑质感，像纪录片旁白解说员，沉稳而有感染力。' },
    { id: 'elf', name: '森林小精灵', emoji: '/assets/icons/1f9da.png', description: '一个活泼俏皮的小精灵声音，音调偏高，带着一点空灵的童声感，语速轻快，充满幻想色彩。' }
  ]
}

function getAvailableVoices() {
  return [
    { id: '冰糖', name: '冰糖', language: '中文', gender: '女性', description: '甜美活泼的中文女声', emoji: '/assets/icons/1f469.png' },
    { id: '茉莉', name: '茉莉', language: '中文', gender: '女性', description: '温柔细腻的中文女声', emoji: '/assets/icons/1f469.png' },
    { id: '苏打', name: '苏打', language: '中文', gender: '男性', description: '清爽阳光的中文男声', emoji: '/assets/icons/1f468.png' },
    { id: '白桦', name: '白桦', language: '中文', gender: '男性', description: '沉稳大气的中文男声', emoji: '/assets/icons/1f468.png' },
    { id: 'Mia', name: 'Mia', language: '英文', gender: '女性', description: '自然流畅的英文女声', emoji: '/assets/icons/1f469-200d-1f9b0.png' },
    { id: 'Chloe', name: 'Chloe', language: '英文', gender: '女性', description: '明亮清晰的英文女声', emoji: '/assets/icons/1f469-200d-1f9b0.png' },
    { id: 'Milo', name: 'Milo', language: '英文', gender: '男性', description: '温暖稳重的英文男声', emoji: '/assets/icons/1f468-200d-1f9b0.png' },
    { id: 'Dean', name: 'Dean', language: '英文', gender: '男性', description: '深沉有力的英文男声', emoji: '/assets/icons/1f468-200d-1f9b0.png' }
  ]
}

function validateCloneAudio(tempFilePath, duration) {
  var maxDuration = VOICE_CLONE_CONFIG.maxDuration
  var minDuration = VOICE_CLONE_CONFIG.minDuration

  if (!tempFilePath) {
    return { valid: false, error: '音频文件路径为空', errorCode: 'EMPTY_PATH' }
  }

  if (duration !== undefined && duration !== null) {
    if (duration < minDuration) {
      return { valid: false, error: '录音时长不足，请至少录制 ' + minDuration + ' 秒', errorCode: 'DURATION_TOO_SHORT' }
    }
    if (duration > maxDuration) {
      return { valid: false, error: '录音时长过长，请控制在 ' + maxDuration + ' 秒以内', errorCode: 'DURATION_TOO_LONG' }
    }
  }

  return { valid: true, recommendedDuration: VOICE_CLONE_CONFIG.recommendedDuration }
}

function recordAndRecognize(options) {
  var opts = options || {}
  var maxDuration = opts.maxDuration || 60000

  return new Promise(function(resolve, reject) {
    var systemInfo = wx.getSystemInfoSync()
    var platform = systemInfo && systemInfo.platform
    if (platform === 'windows' || platform === 'mac') {
      reject(new Error('当前设备不支持录音功能，请在手机上使用'))
      return
    }

    var recorderManager
    try {
      recorderManager = wx.getRecorderManager()
    } catch (e) {
      reject(new Error('录音功能初始化失败'))
      return
    }

    var recordingTimer = null
    var duration = 0

    recorderManager.onStart(function() {
      duration = 0
      recordingTimer = setInterval(function() {
        duration++
        if (duration >= (maxDuration / 1000)) {
          try { recorderManager.stop() } catch (e) {}
        }
      }, 1000)
    })

    recorderManager.onStop(function(res) {
      if (recordingTimer) { clearInterval(recordingTimer); recordingTimer = null }
      if (res.tempFilePath) {
        resolve({
          tempFilePath: res.tempFilePath,
          duration: res.duration || duration,
          fileSize: res.fileSize,
          format: 'mp3'
        })
      } else {
        reject(new Error('录音文件未生成'))
      }
    })

    recorderManager.onError(function(err) {
      if (recordingTimer) { clearInterval(recordingTimer); recordingTimer = null }
      reject(new Error('录音失败: ' + (err.errMsg || '未知错误')))
    })

    wx.authorize({
      scope: 'scope.record',
      success: function() {
        recorderManager.start({
          duration: maxDuration,
          format: 'mp3',
          sampleRate: 16000,
          numberOfChannels: 1,
          encodeBitRate: 96000
        })
      },
      fail: function() {
        reject(new Error('录音权限获取失败'))
      }
    })
  })
}

function uploadCloneAudioToCloud(tempFilePath) {
  return new Promise(function(resolve, reject) {
    var cloudPath = 'voice-clone-samples/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.mp3'
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: tempFilePath,
      success: function(res) {
        resolve(res.fileID)
      },
      fail: function(err) {
        reject(new Error('上传克隆音频样本失败: ' + (err.errMsg || '未知错误')))
      }
    })
  })
}

module.exports = {
  synthesizeVoice: synthesizeVoice,
  synthesizeWithClone: synthesizeWithClone,
  synthesizeVoiceDesign: synthesizeVoiceDesign,
  synthesizeVoiceAsync: synthesizeVoiceAsync,
  synthesizeCloneAsync: synthesizeCloneAsync,
  recordAndRecognize: recordAndRecognize,
  uploadCloneAudioToCloud: uploadCloneAudioToCloud,
  getAvailableVoices: getAvailableVoices,
  getVoiceDesignPresets: getVoiceDesignPresets,
  extractAudioUrl: extractAudioUrl,
  validateCloneAudio: validateCloneAudio,
  getUserFriendlyErrorMessage: getUserFriendlyErrorMessage,
  categorizeError: categorizeError,
  ERROR_CATEGORIES: ERROR_CATEGORIES,
  TTS_DEFAULT_CONFIG: TTS_DEFAULT_CONFIG,
  VOICE_CLONE_CONFIG: VOICE_CLONE_CONFIG
}