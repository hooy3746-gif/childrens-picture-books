var ttsConfig = {}
try {
  ttsConfig = require('./tts-config.json')
} catch (e) {
  console.warn('[mimo-config] 无法加载 tts-config.json，将仅依赖环境变量')
}

var mimoConf = (ttsConfig && ttsConfig.mimo) || {}
var wcodeConf = (ttsConfig && ttsConfig.wcode) || {}

var MIMO_API_BASE = mimoConf.apiBase || 'https://api.xiaomimimo.com/v1'
var MIMO_TTS_ENDPOINT = MIMO_API_BASE + '/chat/completions'

var MIMO_TTS_MODELS = {
  STANDARD: 'mimo-v2.5-tts',
  VOICE_DESIGN: 'mimo-v2.5-tts-voicedesign',
  VOICE_CLONE: 'mimo-v2.5-tts-voiceclone'
}

var MIMO_VOICES = {
  DEFAULT: 'mimo_default',
  BINGTANG: '冰糖',
  MOLI: '茉莉',
  SUDA: '苏打',
  BAIHUA: '白桦',
  MIA: 'Mia',
  CHLOE: 'Chloe',
  MILO: 'Milo',
  DEAN: 'Dean'
}

var MIMO_PRESET_VOICE_LIST = [
  { id: '冰糖', name: '冰糖', language: '中文', gender: '女性', description: '甜美活泼的中文女声', emoji: '👩' },
  { id: '茉莉', name: '茉莉', language: '中文', gender: '女性', description: '温柔细腻的中文女声', emoji: '👩' },
  { id: '苏打', name: '苏打', language: '中文', gender: '男性', description: '清爽阳光的中文男声', emoji: '👨' },
  { id: '白桦', name: '白桦', language: '中文', gender: '男性', description: '沉稳大气的中文男声', emoji: '👨' },
  { id: 'Mia', name: 'Mia', language: '英文', gender: '女性', description: '自然流畅的英文女声', emoji: '👩‍🦰' },
  { id: 'Chloe', name: 'Chloe', language: '英文', gender: '女性', description: '明亮清晰的英文女声', emoji: '👩‍🦰' },
  { id: 'Milo', name: 'Milo', language: '英文', gender: '男性', description: '温暖稳重的英文男声', emoji: '👨‍🦰' },
  { id: 'Dean', name: 'Dean', language: '英文', gender: '男性', description: '深沉有力的英文男声', emoji: '👨‍🦰' }
]

var MIMO_AUDIO_FORMATS = {
  WAV: 'wav',
  PCM16: 'pcm16'
}

var MIMO_VALID_AUDIO_FORMATS = ['wav', 'pcm16']

var MIMO_TEXT_LIMITS = {
  MAX_TOTAL_LENGTH: 5000,
  MIN_TEXT_LENGTH: 1,
  DEFAULT_CHUNK_SIZE: 2000
}

var MIMO_VOICE_CLONE_CONFIG = {
  MAX_CLONE_AUDIO_SIZE_BYTES: 10 * 1024 * 1024,
  VALID_SAMPLE_RATES: [8000, 16000, 22050, 24000, 44100, 48000],
  VALID_FORMATS: ['mp3', 'wav', 'm4a', 'aac', 'ogg'],
  MAX_CLONE_AUDIO_DURATION_SECONDS: 300,
  RECOMMENDED_MIN_DURATION_SECONDS: 5,
  RECOMMENDED_SAMPLE_RATE: 16000,
  VALID_CHANNELS: [1, 2]
}

var MIMO_TTS_TIMEOUT_MS = mimoConf.timeout || 120000
var MIMO_TTS_STREAMING_TIMEOUT_MS = mimoConf.streamingTimeout || 180000
var MIMO_MAX_RETRIES = mimoConf.maxRetries || 3
var MIMO_RETRY_BASE_DELAY_MS = 1000
var MIMO_RETRY_MAX_DELAY_MS = 10000

var MIMO_CONCURRENCY = {
  MAX_CONCURRENT_REQUESTS: mimoConf.maxConcurrentRequests || 5,
  QUEUE_TIMEOUT_MS: mimoConf.queueTimeout || 300000,
  REQUEST_SLOT_WAIT_MS: 500
}

var MIMO_ERROR_MAP = {
  400: { code: 'MIMO_INVALID_REQUEST', message: '请求参数错误，请检查文本内容、音色名称和参数格式' },
  401: { code: 'MIMO_AUTH_FAILED', message: 'MiMo API 鉴权失败，请检查 API Key 是否正确配置且未过期' },
  403: { code: 'MIMO_FORBIDDEN', message: 'MiMo API 访问被拒绝，账户可能余额不足或权限受限' },
  404: { code: 'MIMO_NOT_FOUND', message: 'MiMo API 资源不存在，请检查模型名称是否正确' },
  408: { code: 'MIMO_TIMEOUT', message: 'MiMo API 请求超时，文本过长或服务繁忙，请稍后重试' },
  413: { code: 'MIMO_PAYLOAD_TOO_LARGE', message: '请求体过大，请缩短文本或压缩音频样本' },
  422: { code: 'MIMO_UNPROCESSABLE', message: '请求参数无法处理，请检查音频格式或文本编码' },
  429: { code: 'MIMO_RATE_LIMITED', message: 'MiMo API 请求频率超限，请稍后重试' },
  500: { code: 'MIMO_SERVER_ERROR', message: 'MiMo 服务器内部错误，请稍后重试' },
  502: { code: 'MIMO_BAD_GATEWAY', message: 'MiMo 网关错误，服务可能正在维护' },
  503: { code: 'MIMO_SERVICE_UNAVAILABLE', message: 'MiMo 服务暂不可用，请稍后重试' }
}

var MIMO_ERROR_CATEGORIES = {
  VALIDATION: { code: 'VALIDATION_ERROR', message: '输入参数验证失败' },
  AUTH: { code: 'AUTH_ERROR', message: '认证失败' },
  RATE_LIMIT: { code: 'RATE_LIMIT', message: '请求频率超限' },
  SERVICE: { code: 'SERVICE_ERROR', message: 'MiMo 服务异常' },
  NETWORK: { code: 'NETWORK_ERROR', message: '网络请求失败' },
  CLONE_AUDIO: { code: 'CLONE_AUDIO_ERROR', message: '克隆音频处理失败' },
  STORAGE: { code: 'STORAGE_ERROR', message: '云存储操作失败' },
  UNKNOWN: { code: 'UNKNOWN_ERROR', message: '未知错误' }
}

function getEnvValue() {
  for (var i = 0; i < arguments.length; i++) {
    var val = process.env[arguments[i]]
    if (val && val.trim().length > 0) {
      return val.trim()
    }
  }
  return ''
}

function getMimoApiKey() {
  var apiKey = getEnvValue('MIMO_API_KEY', 'TARO_APP_MIMO_API_KEY', 'XIAOMI_MIMO_API_KEY')
  if (apiKey) {
    return apiKey
  }

  if (mimoConf.apiKey) {
    return mimoConf.apiKey
  }

  return ''
}

function getWcodeApiKey() {
  var apiKey = getEnvValue('WCODE_API_KEY', 'DOUBAO_API_KEY', 'TARO_APP_DOUBAO_API_KEY')
  if (apiKey) {
    return apiKey
  }

  if (wcodeConf.apiKey) {
    return wcodeConf.apiKey
  }

  return ''
}

function mapMimoError(statusCode, responseData) {
  var mapped = MIMO_ERROR_MAP[statusCode]
  if (mapped) {
    return {
      code: mapped.code,
      message: mapped.message,
      category: categorizeErrorByStatusCode(statusCode)
    }
  }

  var apiErrorMessage = extractApiErrorMessage(responseData)
  if (apiErrorMessage && apiErrorMessage.length > 0 && apiErrorMessage.length <= 200) {
    return {
      code: 'MIMO_API_ERROR_' + statusCode,
      message: 'MiMo TTS 错误: ' + apiErrorMessage,
      category: categorizeErrorByStatusCode(statusCode)
    }
  }

  return {
    code: 'MIMO_UNKNOWN_' + statusCode,
    message: 'MiMo TTS 请求失败，状态码: ' + statusCode,
    category: MIMO_ERROR_CATEGORIES.UNKNOWN.code
  }
}

function extractApiErrorMessage(responseData) {
  if (!responseData) return ''
  if (typeof responseData === 'string') return responseData

  var error = responseData.error
  if (!error) return ''

  if (typeof error === 'string') return error
  if (error.message) return error.message
  if (error.code) return error.code

  return JSON.stringify(error).substring(0, 200)
}

function categorizeErrorByStatusCode(statusCode) {
  if (statusCode === 401 || statusCode === 403) return MIMO_ERROR_CATEGORIES.AUTH.code
  if (statusCode === 429) return MIMO_ERROR_CATEGORIES.RATE_LIMIT.code
  if (statusCode >= 500) return MIMO_ERROR_CATEGORIES.SERVICE.code
  if (statusCode === 408) return MIMO_ERROR_CATEGORIES.SERVICE.code
  if (statusCode >= 400) return MIMO_ERROR_CATEGORIES.VALIDATION.code
  return MIMO_ERROR_CATEGORIES.UNKNOWN.code
}

function isMimoRetryableError(statusCode) {
  return statusCode === 429 || statusCode === 408 || statusCode >= 500 || statusCode === 0
}

function getRetryDelay(attempt, baseDelayMs) {
  var base = baseDelayMs || MIMO_RETRY_BASE_DELAY_MS
  var jitter = Math.floor(Math.random() * 500)
  return Math.min(base * Math.pow(2, attempt) + jitter, MIMO_RETRY_MAX_DELAY_MS)
}

function splitTextForTts(text, maxChunkSize) {
  var limit = maxChunkSize || MIMO_TEXT_LIMITS.DEFAULT_CHUNK_SIZE
  if (!text || text.length <= limit) {
    return text ? [text] : []
  }

  var chunks = []
  var remaining = text

  while (remaining.length > 0) {
    if (remaining.length <= limit) {
      chunks.push(remaining)
      break
    }

    var splitIndex = -1
    var searchRange = remaining.substring(0, limit)

    var lastNewline = searchRange.lastIndexOf('\n')
    var lastPeriod = searchRange.lastIndexOf('\u3002')
    var lastExclamation = searchRange.lastIndexOf('\uff01')
    var lastQuestion = searchRange.lastIndexOf('\uff1f')
    var lastComma = searchRange.lastIndexOf('\uff0c')
    var lastSemicolon = searchRange.lastIndexOf('\uff1b')

    splitIndex = Math.max(lastNewline, lastPeriod, lastExclamation, lastQuestion, lastComma, lastSemicolon)

    if (splitIndex <= 0) {
      splitIndex = limit
    } else {
      splitIndex += 1
    }

    chunks.push(remaining.substring(0, splitIndex))
    remaining = remaining.substring(splitIndex)
  }

  return chunks
}

function generateRequestId(prefix) {
  var ts = Date.now().toString(36)
  var rand = Math.random().toString(36).slice(2, 10)
  return (prefix || 'mimo') + '_' + ts + '_' + rand
}

function validateTtsText(text) {
  if (!text || typeof text !== 'string') {
    return { valid: false, error: '缺少文本内容参数 text', code: 'MISSING_TEXT' }
  }
  var trimmed = text.trim()
  if (trimmed.length < MIMO_TEXT_LIMITS.MIN_TEXT_LENGTH) {
    return { valid: false, error: '文本内容不能为空', code: 'EMPTY_TEXT' }
  }
  if (trimmed.length > MIMO_TEXT_LIMITS.MAX_TOTAL_LENGTH) {
    return { valid: false, error: '文本内容超过最大长度限制 ' + MIMO_TEXT_LIMITS.MAX_TOTAL_LENGTH + ' 字符', code: 'TEXT_TOO_LONG' }
  }
  return { valid: true, trimmedText: trimmed, length: trimmed.length }
}

function validateModel(model) {
  var validModels = Object.values(MIMO_TTS_MODELS)
  if (!model) {
    return { valid: true, resolvedModel: MIMO_TTS_MODELS.STANDARD }
  }
  if (validModels.indexOf(model) === -1) {
    return {
      valid: false,
      error: '不支持的模型: ' + model + '，有效值: ' + validModels.join(', '),
      code: 'INVALID_MODEL'
    }
  }
  return { valid: true, resolvedModel: model }
}

function validateVoice(voice, model) {
  if (model === MIMO_TTS_MODELS.VOICE_CLONE) {
    return { valid: true, resolvedVoice: null }
  }
  if (model === MIMO_TTS_MODELS.VOICE_DESIGN) {
    return { valid: true, resolvedVoice: null }
  }

  var allVoices = Object.values(MIMO_VOICES)
  if (!voice) {
    return { valid: true, resolvedVoice: MIMO_VOICES.BINGTANG }
  }
  if (allVoices.indexOf(voice) === -1) {
    return {
      valid: false,
      error: '不支持的音色: ' + voice + '，有效值: ' + allVoices.join(', '),
      code: 'INVALID_VOICE'
    }
  }
  return { valid: true, resolvedVoice: voice }
}

function validateAudioFormat(format) {
  if (!format) {
    return { valid: true, resolvedFormat: MIMO_AUDIO_FORMATS.WAV }
  }
  if (MIMO_VALID_AUDIO_FORMATS.indexOf(format) === -1) {
    return {
      valid: false,
      error: '不支持的音频格式: ' + format + '，有效值: ' + MIMO_VALID_AUDIO_FORMATS.join(', '),
      code: 'INVALID_FORMAT'
    }
  }
  return { valid: true, resolvedFormat: format }
}

function validateCloneAudioFileID(fileID) {
  if (!fileID || typeof fileID !== 'string') {
    return { valid: false, error: '缺少克隆音频样本 fileID', code: 'MISSING_CLONE_AUDIO' }
  }
  if (!fileID.startsWith('cloud://')) {
    return { valid: false, error: '克隆音频 fileID 格式无效，需为 cloud:// 开头的云存储路径', code: 'INVALID_CLONE_FILEID' }
  }
  return { valid: true, fileID: fileID }
}

function validateTtsRequest(params) {
  var errors = []

  var textValidation = validateTtsText(params.text)
  if (!textValidation.valid) {
    errors.push({ field: 'text', message: textValidation.error, code: textValidation.code })
  }

  var modelValidation = validateModel(params.model)
  if (!modelValidation.valid) {
    errors.push({ field: 'model', message: modelValidation.error, code: modelValidation.code })
  }

  var voiceValidation = validateVoice(params.timbre || params.voice, modelValidation.resolvedModel)
  if (!voiceValidation.valid) {
    errors.push({ field: 'timbre', message: voiceValidation.error, code: voiceValidation.code })
  }

  var formatValidation = validateAudioFormat(params.file_format || params.format)
  if (!formatValidation.valid) {
    errors.push({ field: 'file_format', message: formatValidation.error, code: formatValidation.code })
  }

  if (params.cloneAudioFileID) {
    var cloneValidation = validateCloneAudioFileID(params.cloneAudioFileID)
    if (!cloneValidation.valid) {
      errors.push({ field: 'cloneAudioFileID', message: cloneValidation.error, code: cloneValidation.code })
    }
  }

  if (params.voiceStyle && typeof params.voiceStyle === 'string' && params.voiceStyle.length > 2000) {
    errors.push({ field: 'voiceStyle', message: '语音风格描述不能超过 2000 字符', code: 'VOICE_STYLE_TOO_LONG' })
  }

  if (errors.length > 0) {
    return { valid: false, errors: errors }
  }

  return {
    valid: true,
    validatedParams: {
      text: textValidation.trimmedText,
      model: modelValidation.resolvedModel,
      voice: voiceValidation.resolvedVoice,
      format: formatValidation.resolvedFormat,
      cloneAudioFileID: params.cloneAudioFileID || null,
      voiceStyle: params.voiceStyle || params.stylePrompt || '用自然流畅的语调朗读以下文本',
      cacheKey: params.cacheKey || null,
      saveToCloud: !!params.saveToCloud,
      userId: params.userId || 'guest',
      stream: !!params.stream
    }
  }
}

function createStandardErrorResponse(statusCode, errorMessage, errorCode, errorCategory) {
  return {
    success: false,
    statusCode: statusCode || 500,
    error: errorMessage,
    errorCode: errorCode || 'UNKNOWN_ERROR',
    errorCategory: errorCategory || MIMO_ERROR_CATEGORIES.UNKNOWN.code,
    data: {
      error_message: errorMessage,
      error_code: errorCode || 'UNKNOWN_ERROR'
    },
    headers: {}
  }
}

var MIMO_TEXT_CHUNK_SIZE = mimoConf.textChunkSize || MIMO_TEXT_LIMITS.DEFAULT_CHUNK_SIZE

module.exports = {
  MIMO_API_BASE: MIMO_API_BASE,
  MIMO_TTS_ENDPOINT: MIMO_TTS_ENDPOINT,
  MIMO_TTS_MODELS: MIMO_TTS_MODELS,
  MIMO_VOICES: MIMO_VOICES,
  MIMO_PRESET_VOICE_LIST: MIMO_PRESET_VOICE_LIST,
  MIMO_AUDIO_FORMATS: MIMO_AUDIO_FORMATS,
  MIMO_VALID_AUDIO_FORMATS: MIMO_VALID_AUDIO_FORMATS,
  MIMO_TEXT_LIMITS: MIMO_TEXT_LIMITS,
  MIMO_VOICE_CLONE_CONFIG: MIMO_VOICE_CLONE_CONFIG,
  MIMO_TTS_TIMEOUT_MS: MIMO_TTS_TIMEOUT_MS,
  MIMO_TTS_STREAMING_TIMEOUT_MS: MIMO_TTS_STREAMING_TIMEOUT_MS,
  MIMO_MAX_RETRIES: MIMO_MAX_RETRIES,
  MIMO_RETRY_BASE_DELAY_MS: MIMO_RETRY_BASE_DELAY_MS,
  MIMO_RETRY_MAX_DELAY_MS: MIMO_RETRY_MAX_DELAY_MS,
  MIMO_CONCURRENCY: MIMO_CONCURRENCY,
  MIMO_ERROR_MAP: MIMO_ERROR_MAP,
  MIMO_ERROR_CATEGORIES: MIMO_ERROR_CATEGORIES,
  MIMO_TEXT_CHUNK_SIZE: MIMO_TEXT_CHUNK_SIZE,
  getMimoApiKey: getMimoApiKey,
  getWcodeApiKey: getWcodeApiKey,
  mapMimoError: mapMimoError,
  extractApiErrorMessage: extractApiErrorMessage,
  isMimoRetryableError: isMimoRetryableError,
  getRetryDelay: getRetryDelay,
  splitTextForTts: splitTextForTts,
  generateRequestId: generateRequestId,
  validateTtsRequest: validateTtsRequest,
  validateTtsText: validateTtsText,
  validateModel: validateModel,
  validateVoice: validateVoice,
  validateAudioFormat: validateAudioFormat,
  validateCloneAudioFileID: validateCloneAudioFileID,
  createStandardErrorResponse: createStandardErrorResponse
}