/**
 * Agnes AI 客户端（文本 / 图片 / 视频）
 * 只依赖 Node 内置模块，可被多个云函数目录复用（各目录放一份相同的副本）。
 */

const https = require('https')
const { URL } = require('url')
const agnesConfig = require('./agnes-config')

const DEFAULT_TIMEOUT_MS = 60000

function maskKey(key) {
  if (!key) return 'missing'
  if (key.length <= 10) return '***'
  return key.substring(0, 6) + '***' + key.substring(key.length - 4)
}

/**
 * 发起一次 HTTPS 请求并解析 JSON 响应，永不因业务错误码 throw（只在网络异常时 reject）
 */
function requestAgnesJson(options) {
  const opts = options || {}
  const method = opts.method || 'POST'
  const url = opts.url
  const headers = opts.headers || {}
  const timeoutMs = opts.timeoutMs || DEFAULT_TIMEOUT_MS
  const tag = opts.tag || 'agnes'

  return new Promise((resolve, reject) => {
    let target
    try {
      target = new URL(url)
    } catch (error) {
      reject(new Error('无效的 Agnes 请求地址: ' + url))
      return
    }

    const body = opts.body ? JSON.stringify(opts.body) : null
    const requestHeaders = Object.assign(
      {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      headers
    )

    if (body) {
      requestHeaders['Content-Length'] = Buffer.byteLength(body)
    }

    const request = https.request(
      target,
      {
        method,
        headers: requestHeaders,
        timeout: timeoutMs
      },
      (response) => {
        const chunks = []
        response.on('data', (chunk) => chunks.push(chunk))
        response.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let parsed = text
          try {
            parsed = text ? JSON.parse(text) : {}
          } catch (error) {
            console.warn('[' + tag + '] Agnes 响应 JSON 解析失败，按文本返回:', String(text).substring(0, 200))
          }
          resolve({
            statusCode: response.statusCode || 500,
            data: parsed,
            headers: response.headers || {}
          })
        })
      }
    )

    request.on('timeout', () => {
      request.destroy(new Error('Agnes 请求超时（' + timeoutMs + 'ms）'))
    })

    request.on('error', (error) => {
      reject(error)
    })

    if (body) {
      request.write(body)
    }
    request.end()
  })
}

function extractAgnesErrorMessage(payload, fallback) {
  if (!payload) return fallback || 'Agnes 接口请求失败'
  if (typeof payload === 'string') return payload
  if (payload.error && typeof payload.error === 'string') return payload.error
  if (payload.error && payload.error.message) return payload.error.message
  if (payload.error_message) return payload.error_message
  if (payload.message) return payload.message
  if (payload.detail) {
    if (typeof payload.detail === 'string') return payload.detail
    if (Array.isArray(payload.detail)) {
      return payload.detail
        .map((item) => (item && (item.msg || item.message)) || JSON.stringify(item))
        .join('; ')
    }
  }
  return fallback || 'Agnes 接口请求失败'
}

/**
 * 文本模型：Chat Completions
 * @param {Object} params { messages, temperature, maxTokens, stream }
 * @returns {Promise<{statusCode:number, raw:any, content:string, error:string}>}
 */
async function chatCompletion(params) {
  const p = params || {}
  const apiKey = agnesConfig.getAgnesApiKey()
  const body = {
    model: agnesConfig.AGNES_MODELS.TEXT,
    messages: p.messages || [],
    temperature: typeof p.temperature === 'number' ? p.temperature : 0.7
  }
  if (p.maxTokens) {
    body.max_tokens = p.maxTokens
  }
  if (p.topP) {
    body.top_p = p.topP
  }

  if (!apiKey) {
    return { statusCode: 500, raw: null, content: '', error: 'AGNES_API_KEY 未配置' }
  }

  try {
    const response = await requestAgnesJson({
      url: agnesConfig.AGNES_ENDPOINTS.chat,
      method: 'POST',
      body,
      headers: { Authorization: 'Bearer ' + apiKey },
      timeoutMs: p.timeoutMs || agnesConfig.AGNES_TEXT_TIMEOUT_MS,
      tag: 'agnes-chat'
    })

    const success = response.statusCode >= 200 && response.statusCode < 300
    if (!success) {
      return {
        statusCode: response.statusCode,
        raw: response.data,
        content: '',
        error: extractAgnesErrorMessage(response.data, 'Agnes 文本模型请求失败（' + response.statusCode + '）')
      }
    }

    const data = response.data || {}
    const choice = data.choices && data.choices[0]
    let content = ''
    if (choice && choice.message) {
      if (typeof choice.message.content === 'string') {
        content = choice.message.content
      } else if (Array.isArray(choice.message.content)) {
        content = choice.message.content
          .map((part) => (typeof part === 'string' ? part : part.text || ''))
          .join('')
      }
    }

    return { statusCode: response.statusCode, raw: data, content: content, error: '' }
  } catch (error) {
    return { statusCode: 500, raw: null, content: '', error: error.message || 'Agnes 文本模型请求异常' }
  }
}

/**
 * 图片模型：文生图 / 图生图 / 多图合成
 *
 * @param {Object} params
 *   prompt     {string} 必填
 *   size       {string} '1K' | '2K' | '3K' | '4K'（兼容 1024x768 写法）
 *   ratio      {string} '1:1' | '3:4' | '4:3' | '16:9' | '9:16' | '2:3' | '3:2' | '21:9'
 *   images     {string[]} 图生图 / 多图合成的输入图片（公网 URL 或 data:image/...;base64,...）
 *   responseFormat {'url' | 'b64_json'}
 *   returnBase64 {boolean} 文生图需要 base64 时使用
 * @returns {Promise<{success:boolean,statusCode:number,error:string,imageUrls:string[],raw:any,taskId:string}>}
 */
async function generateImage(params) {
  const p = params || {}
  const apiKey = agnesConfig.getAgnesApiKey()

  if (!apiKey) {
    return { success: false, statusCode: 500, error: 'AGNES_API_KEY 未配置', imageUrls: [], raw: null }
  }

  if (!p.prompt || String(p.prompt).trim().length === 0) {
    return { success: false, statusCode: 400, error: '缺少提示词 prompt', imageUrls: [], raw: null }
  }

  const images = Array.isArray(p.images) ? p.images.filter(Boolean).slice(0, agnesConfig.AGNES_IMAGE_MAX_REFERENCE_IMAGES) : []
  const size = agnesConfig.normalizeImageSize(p.size)
  const ratio = agnesConfig.normalizeImageRatio(p.ratio, p.size)
  const responseFormat = p.responseFormat === 'b64_json' ? 'b64_json' : 'url'

  const body = {
    model: agnesConfig.AGNES_MODELS.IMAGE,
    prompt: String(p.prompt),
    size: size,
    ratio: ratio,
    // 注意：response_format 不能放在顶层，必须放进 extra_body；图生图也不需要 tags: ["img2img"]
    extra_body: {
      response_format: responseFormat
    }
  }

  if (images.length > 0) {
    body.extra_body.image = images
  }

  // 文生图需要 base64 时使用 return_base64（文档说明）
  if (responseFormat === 'b64_json' && images.length === 0) {
    body.return_base64 = true
  }

  try {
    const response = await requestAgnesJson({
      url: agnesConfig.AGNES_ENDPOINTS.image,
      method: 'POST',
      body,
      headers: { Authorization: 'Bearer ' + apiKey },
      timeoutMs: p.timeoutMs || agnesConfig.AGNES_IMAGE_TIMEOUT_MS,
      tag: 'agnes-image'
    })

    const success = response.statusCode >= 200 && response.statusCode < 300
    if (!success) {
      return {
        success: false,
        statusCode: response.statusCode,
        error: extractAgnesErrorMessage(response.data, 'Agnes 图片生成失败（' + response.statusCode + '）'),
        imageUrls: [],
        raw: response.data
      }
    }

    const data = response.data || {}
    const list = Array.isArray(data.data) ? data.data : []
    const imageUrls = []
    list.forEach((item) => {
      if (!item) return
      if (item.url) {
        imageUrls.push(item.url)
      } else if (item.b64_json) {
        imageUrls.push('data:image/png;base64,' + item.b64_json)
      }
    })

    if (imageUrls.length === 0) {
      return {
        success: false,
        statusCode: 502,
        error: 'Agnes 图片模型未返回图片地址',
        imageUrls: [],
        raw: data
      }
    }

    return {
      success: true,
      statusCode: response.statusCode,
      error: '',
      imageUrls: imageUrls,
      raw: data,
      taskId: data.task_id || ''
    }
  } catch (error) {
    return { success: false, statusCode: 500, error: error.message || 'Agnes 图片生成请求异常', imageUrls: [], raw: null }
  }
}

/**
 * 用 agnes-3.0-flash 优化/扩写用户输入，使其符合图片模型推荐的提示词结构
 * 失败时回退原 prompt，保证流程不中断
 */
async function optimizeImagePrompt(params) {
  const p = params || {}
  const userPrompt = String(p.prompt || p.userPrompt || '').trim()
  const mode = p.mode === 'img2img' || p.mode === 'compose' ? p.mode : 'text2img'
  const fallback = userPrompt

  if (!userPrompt) {
    return { success: false, prompt: '', error: '缺少需要优化的提示词' }
  }

  const messages = [
    { role: 'system', content: agnesConfig.buildPromptOptimizeSystemPrompt(mode) },
    { role: 'user', content: agnesConfig.buildPromptOptimizeUserPrompt({ userPrompt, mode, style: p.style, context: p.context }) }
  ]

  const result = await chatCompletion({
    messages,
    temperature: 0.7,
    maxTokens: 400,
    timeoutMs: p.timeoutMs || 60000
  })

  if (!result.content) {
    return { success: false, prompt: fallback, error: result.error || '提示词优化失败' }
  }

  const optimized = agnesConfig.sanitizeOptimizedPrompt(result.content, fallback)
  return { success: true, prompt: optimized, original: userPrompt, error: '' }
}

/**
 * 创建视频生成任务
 * @param {Object} params { prompt, seconds, mode, images, firstFrame, lastFrame, aspectRatio, seed }
 */
async function createVideoTask(params) {
  const p = params || {}
  const apiKey = agnesConfig.getAgnesApiKey()
  const videoConf = agnesConfig.AGNES_VIDEO

  if (!apiKey) {
    return { success: false, statusCode: 500, error: 'AGNES_API_KEY 未配置', data: null }
  }

  if (!p.prompt || String(p.prompt).trim().length === 0) {
    return { success: false, statusCode: 400, error: '缺少视频提示词 prompt', data: null }
  }

  const mode = videoConf.MODES.indexOf(p.mode) > -1 ? p.mode : 'text'
  const seconds = String(
    agnesConfig.clampNumber(p.seconds, videoConf.SECONDS_MIN, videoConf.SECONDS_MAX, videoConf.DEFAULT_SECONDS)
  )
  const aspectRatio = agnesConfig.normalizeAspectRatio(p.aspectRatio)

  const body = {
    model: agnesConfig.AGNES_MODELS.VIDEO,
    prompt: String(p.prompt),
    seconds: seconds,
    mode: mode,
    size: videoConf.SIZE, // Flash 仅支持 "720P"
    aspect_ratio: aspectRatio,
    n: 1
  }

  if (typeof p.seed === 'number' && !isNaN(p.seed)) {
    body.seed = Math.floor(p.seed)
  }

  if (mode === 'reference') {
    const images = Array.isArray(p.images) ? p.images.filter(Boolean).slice(0, videoConf.MAX_REFERENCE_IMAGES) : []
    const audios = Array.isArray(p.audios) ? p.audios.filter(Boolean).slice(0, videoConf.MAX_REFERENCE_AUDIOS) : []
    if (images.length === 0 && audios.length === 0) {
      return { success: false, statusCode: 400, error: 'reference 模式至少需要一张参考图片（images）', data: null }
    }
    if (images.length > 0) body.images = images
    if (audios.length > 0) body.audios = audios
  } else if (mode === 'keyframe') {
    const firstFrame = p.firstFrame || p.first_frame
    const lastFrame = p.lastFrame || p.last_frame
    if (!firstFrame && !lastFrame) {
      return { success: false, statusCode: 400, error: 'keyframe 模式需要 first_frame 或 last_frame', data: null }
    }
    if (firstFrame) body.first_frame = firstFrame
    if (lastFrame) body.last_frame = lastFrame
  }

  try {
    const response = await requestAgnesJson({
      url: agnesConfig.AGNES_ENDPOINTS.video,
      method: 'POST',
      body,
      headers: { Authorization: 'Bearer ' + apiKey },
      timeoutMs: videoConf.CREATE_TIMEOUT_MS,
      tag: 'agnes-video'
    })

    const success = response.statusCode >= 200 && response.statusCode < 300
    if (!success) {
      return {
        success: false,
        statusCode: response.statusCode,
        error: extractAgnesErrorMessage(response.data, 'Agnes 视频任务创建失败（' + response.statusCode + '）'),
        data: response.data
      }
    }

    const data = response.data || {}
    const videoId = data.video_id || data.id || data.task_id || ''
    if (!videoId) {
      return { success: false, statusCode: 502, error: 'Agnes 视频接口未返回 video_id', data: data }
    }

    return {
      success: true,
      statusCode: 200,
      error: '',
      data: {
        video_id: videoId,
        id: data.id || videoId,
        task_id: data.task_id || videoId,
        status: data.status || 'queued',
        progress: data.progress || 0,
        seconds: data.seconds || seconds,
        size: data.size || videoConf.SIZE,
        aspect_ratio: aspectRatio,
        mode: mode,
        model: agnesConfig.AGNES_MODELS.VIDEO,
        raw: data
      }
    }
  } catch (error) {
    return { success: false, statusCode: 500, error: error.message || 'Agnes 视频任务创建请求异常', data: null }
  }
}

/**
 * 查询视频任务状态（GET /agnesapi?video_id=xxx&model_name=agnes-video-2.5-flash）
 */
async function queryVideoTask(videoId) {
  const apiKey = agnesConfig.getAgnesApiKey()
  const videoConf = agnesConfig.AGNES_VIDEO

  if (!apiKey) {
    return { success: false, statusCode: 500, error: 'AGNES_API_KEY 未配置', data: null }
  }
  if (!videoId) {
    return { success: false, statusCode: 400, error: '缺少 video_id', data: null }
  }

  const url =
    agnesConfig.AGNES_ENDPOINTS.videoQuery +
    '?video_id=' + encodeURIComponent(videoId) +
    '&model_name=' + encodeURIComponent(agnesConfig.AGNES_MODELS.VIDEO)

  try {
    const response = await requestAgnesJson({
      url: url,
      method: 'GET',
      headers: { Authorization: 'Bearer ' + apiKey },
      timeoutMs: videoConf.QUERY_TIMEOUT_MS,
      tag: 'agnes-video-query'
    })

    if (response.statusCode === 429) {
      return { success: true, statusCode: 429, rateLimited: true, error: '', data: null }
    }

    const success = response.statusCode >= 200 && response.statusCode < 300
    if (!success) {
      return {
        success: false,
        statusCode: response.statusCode,
        error: extractAgnesErrorMessage(response.data, 'Agnes 视频任务查询失败（' + response.statusCode + '）'),
        data: response.data
      }
    }

    const data = response.data || {}
    // 文档：以顶层 status / progress / url 为准，internal_status 与 internal_progress 仅内部字段
    return {
      success: true,
      statusCode: 200,
      error: '',
      rateLimited: false,
      data: {
        video_id: videoId,
        status: data.status || 'pending',
        progress: typeof data.progress === 'number' ? data.progress : 0,
        url: data.url || '',
        seconds: data.seconds || '',
        size: data.size || '',
        error: data.error || null,
        created_at: data.created_at || null,
        completed_at: data.completed_at || null,
        raw: data
      }
    }
  } catch (error) {
    return { success: false, statusCode: 500, error: error.message || 'Agnes 视频任务查询请求异常', data: null }
  }
}

module.exports = {
  maskKey,
  requestAgnesJson,
  extractAgnesErrorMessage,
  chatCompletion,
  generateImage,
  optimizeImagePrompt,
  createVideoTask,
  queryVideoTask
}
