const cloud = require('wx-server-sdk')
const https = require('https')
const {URL} = require('url')
const {
  MIMO_TTS_ENDPOINT,
  MIMO_TTS_MODELS,
  MIMO_VOICES,
  MIMO_AUDIO_FORMATS,
  MIMO_TTS_TIMEOUT_MS,
  MIMO_TTS_STREAMING_TIMEOUT_MS,
  MIMO_MAX_RETRIES,
  MIMO_RETRY_BASE_DELAY_MS,
  MIMO_RETRY_MAX_DELAY_MS,
  MIMO_TEXT_CHUNK_SIZE,
  MIMO_CONCURRENCY,
  getMimoApiKey,
  getWcodeApiKey,
  mapMimoError,
  isMimoRetryableError,
  getRetryDelay,
  splitTextForTts,
  generateRequestId,
  validateTtsRequest,
  createStandardErrorResponse,
  extractApiErrorMessage
} = require('./mimo-config')
const agnesConfig = require('./agnes-config')
const agnesClient = require('./agnes-client')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()

const API_KEY = getWcodeApiKey()
const MIMO_KEY = getMimoApiKey()
console.log('[ai-proxy] 模块加载完成，万码云密钥:', API_KEY ? '已配置' : '缺失', '，MiMo密钥:', MIMO_KEY ? '已配置' : '缺失', '，Agnes密钥:', agnesClient.maskKey(agnesConfig.getAgnesApiKey()))
const REQUIRED_VISION_SOURCE_BYTES = Math.floor(4.5 * 1024 * 1024)
const MIN_VISION_SOURCE_BYTES = 80 * 1024
const CLOUD_OPERATION_TIMEOUT_MS = 45000
const IMAGE_REQUEST_TIMEOUT_MS = 540000
const ASYNC_IMAGE_JOB_COLLECTION = 'ai_image_jobs'
const ASYNC_IMAGE_JOB_STATUS_CODE = 202
const ASYNC_IMAGE_JOB_STALE_PROCESSING_MS = 120000
const CONVERSATION_COLLECTION = 'ai_conversations'
const CONVERSATION_MESSAGES_COLLECTION = 'ai_conversation_messages'

// 文本（agnes-3.0-flash）、图片（agnes-image-2.5-flash）统一走 Agnes AI 官方接口：
//   文本 https://api.agnes-ai.cn/v1/chat/completions
//   图片 https://api.agnes-ai.cn/v1/images/generations（文生图 / 图生图 / 多图合成共用）
// audioToText（语音识别）仍使用万码云；textToAudio（TTS）使用小米 MiMo。
const ACTION_CONFIG = {
  chatCompletions: {
    url: agnesConfig.AGNES_ENDPOINTS.chat
  },
  visionTransform: {
    url: agnesConfig.AGNES_ENDPOINTS.image
  },
  textToImageGenerate: {
    url: agnesConfig.AGNES_ENDPOINTS.image
  },
  audioToText: {
    url: 'https://wcode.net/api/audio/gpt/audio-to-text/v3/transcription'
  },
  textToAudio: {
    url: MIMO_TTS_ENDPOINT
  }
}

function buildAssetId(prefix = 'img') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function buildImageCloudPath(userId, assetType, extension) {
  const safeUserId = userId || 'guest'
  const safeAssetType = assetType || 'generated'
  return `ai-images/${safeUserId}/${safeAssetType}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${extension}`
}

function inferImageExtension(url, contentType, tag) {
  if (contentType && contentType.includes('png')) {
    return 'png'
  }

  if (contentType && contentType.includes('webp')) {
    return 'webp'
  }

  if (contentType && contentType.includes('jpeg')) {
    return 'jpeg'
  }

  try {
    const pathname = new URL(url).pathname.toLowerCase()
    if (pathname.endsWith('.png')) {
      return 'png'
    }
    if (pathname.endsWith('.webp')) {
      return 'webp'
    }
    if (pathname.endsWith('.jpeg')) {
      return 'jpeg'
    }
  } catch (error) {
    console.warn(`[${tag}] 解析图片扩展名失败:`, error.message)
  }

  return 'jpg'
}

function formatFileSize(size) {
  if (typeof size !== 'number' || Number.isNaN(size) || size <= 0) {
    return '0 KB'
  }

  if (size >= 1024 * 1024) {
    return `${(size / (1024 * 1024)).toFixed(2)} MB`
  }

  return `${(size / 1024).toFixed(2)} KB`
}

/**
 * MiMo VoiceClone 文档：参考音频以 Data URI 形式放在 audio.voice 中传入
 * https://mimo.mi.com/models/zh-CN/mimo-v2.5-tts-voiceclone
 */
function buildMimoAudioDataUri(base64, fileId) {
  const lower = String(fileId || '').toLowerCase()
  let mime = 'audio/wav'
  if (lower.indexOf('.mp3') > -1) mime = 'audio/mpeg'
  else if (lower.indexOf('.m4a') > -1) mime = 'audio/mp4'
  else if (lower.indexOf('.aac') > -1) mime = 'audio/aac'
  else if (lower.indexOf('.ogg') > -1) mime = 'audio/ogg'
  return 'data:' + mime + ';base64,' + base64
}

function withTimeout(promise, timeoutMs, errorMessage) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(errorMessage))
    }, timeoutMs)

    Promise.resolve(promise)
      .then((result) => {
        clearTimeout(timer)
        resolve(result)
      })
      .catch((error) => {
        clearTimeout(timer)
        reject(error)
      })
  })
}

function requestBinary(url, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        timeout: 60000,
        headers: {
          'User-Agent': 'wechat-cloud-function'
        }
      },
      (response) => {
        const statusCode = response.statusCode || 500
        const location = response.headers && response.headers.location

        if (statusCode >= 300 && statusCode < 400 && location) {
          if (redirectCount >= 5) {
            reject(new Error('下载图片重定向次数过多'))
            return
          }

          response.resume()
          resolve(requestBinary(location, redirectCount + 1))
          return
        }

        const chunks = []
        response.on('data', (chunk) => {
          chunks.push(chunk)
        })

        response.on('end', () => {
          const buffer = Buffer.concat(chunks)

          if (statusCode < 200 || statusCode >= 300) {
            reject(new Error(`下载图片失败: ${statusCode}`))
            return
          }

          resolve({
            buffer,
            contentType: response.headers['content-type'] || 'image/jpeg'
          })
        })
      }
    )

    request.on('timeout', () => {
      request.destroy(new Error('下载图片超时'))
    })

    request.on('error', (error) => {
      reject(error)
    })
  })
}

function requestStream(url, data, headers, tag, onChunk, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(data || {})
    const request = https.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          ...(headers || {})
        },
        timeout: timeoutMs
      },
      (response) => {
        let buffer = ''
        
        response.on('data', (chunk) => {
          buffer += chunk.toString('utf8')
          
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''
          
          lines.forEach(line => {
            line = line.trim()
            if (line.startsWith('data: ')) {
              const dataStr = line.substring(6).trim()
              if (dataStr === '[DONE]') {
                return
              }
              
              try {
                const chunkData = JSON.parse(dataStr)
                if (typeof onChunk === 'function') {
                  onChunk(chunkData)
                }
              } catch (error) {
                console.warn(`[${tag}] 解析流式响应失败:`, error.message)
              }
            }
          })
        })

        response.on('end', () => {
          resolve({
            statusCode: response.statusCode || 200,
            headers: response.headers || {}
          })
        })
      }
    )

    request.on('timeout', () => {
      request.destroy(new Error('请求超时'))
    })

    request.on('error', (error) => {
      reject(error)
    })

    request.write(body)
    request.end()
  })
}

function requestJson(url, data, headers, tag, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(data || {})
    const request = https.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          ...(headers || {})
        },
        timeout: timeoutMs
      },
      (response) => {
        const chunks = []

        response.on('data', (chunk) => {
          chunks.push(chunk)
        })

        response.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let parsed = text

          try {
            parsed = text ? JSON.parse(text) : {}
          } catch (error) {
            console.warn(`[${tag}] 响应 JSON 解析失败，按文本返回:`, error.message)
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
      request.destroy(new Error('请求超时'))
    })

    request.on('error', (error) => {
      reject(error)
    })

    request.write(body)
    request.end()
  })
}

function extractErrorMessage(payload, fallbackMessage) {
  if (!payload) {
    return fallbackMessage
  }

  if (typeof payload === 'string') {
    return payload
  }

  return (
    payload.error_message ||
    payload.message ||
    (payload.error && payload.error.message) ||
    payload.error ||
    fallbackMessage
  )
}

function isAsyncImageAction(action) {
  return (
    action === 'visionTransformFromCloud' ||
    action === 'textToImageGenerateToCloud' ||
    action === 'visionTransform' ||
    action === 'textToImageGenerate'
  )
}

function buildAsyncImageJobId() {
  return buildAssetId('imgjob')
}

function sanitizeAsyncJobData(data) {
  const next = {
    ...(data || {})
  }

  delete next.asyncMode
  return next
}

function toTimestamp(value) {
  if (!value) {
    return 0
  }

  if (value instanceof Date) {
    return value.getTime()
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0
  }

  if (typeof value === 'string') {
    const parsed = new Date(value).getTime()
    return Number.isNaN(parsed) ? 0 : parsed
  }

  if (typeof value === 'object') {
    if (value.$date) {
      return toTimestamp(value.$date)
    }
    if (value._seconds) {
      return Number(value._seconds) * 1000
    }
  }

  return 0
}

/**
 * 调用 Agnes Image 2.5 Flash，并转换成旧版 wcode 图片响应的结构
 * （旧代码读取的是 response.data.status === 'success' 且 response.data.data.image_urls）
 */
async function requestAgnesImageAsLegacyResponse(options) {
  const opts = options || {}
  const result = await agnesClient.generateImage({
    prompt: opts.prompt,
    size: opts.size,
    ratio: opts.ratio,
    images: opts.images,
    responseFormat: opts.responseFormat
  })

  if (!result.success) {
    return {
      statusCode: result.statusCode || 500,
      data: {
        status: 'failed',
        error_message: result.error,
        error: result.error
      },
      headers: {}
    }
  }

  return {
    statusCode: 200,
    data: {
      status: 'success',
      created: result.raw && result.raw.created,
      task_id: result.taskId || '',
      model: agnesConfig.AGNES_MODELS.IMAGE,
      data: {
        image_urls: result.imageUrls,
        provider_image_urls: result.imageUrls,
        image_url: result.imageUrls[0] || ''
      }
    },
    headers: {}
  }
}

function createAiProxyHandlers(options = {}) {
  const tag = options.tag || 'ai-proxy'
  const ensuredCollections = new Set()

  async function ensureCollectionExists(name) {
    if (!name || ensuredCollections.has(name)) {
      return
    }

    if (typeof db.listCollections !== 'function' || typeof db.createCollection !== 'function') {
      return
    }

    try {
      const collections = await db.listCollections()
      const exists = Array.isArray(collections && collections.data) && collections.data.some((item) => item.name === name)

      if (!exists) {
        await db.createCollection(name)
        console.log(`[${tag}] 自动创建集合成功:`, name)
      }

      ensuredCollections.add(name)
    } catch (error) {
      const message = error && error.message ? error.message : String(error || '')

      if (
        message.includes('already exists') ||
        message.includes('集合已存在') ||
        message.includes('Collection already exists')
      ) {
        ensuredCollections.add(name)
        return
      }

      throw error
    }
  }

  async function getCloudTempFileUrl(fileID) {
    const result = await withTimeout(
      cloud.getTempFileURL({
        fileList: [fileID]
      }),
      CLOUD_OPERATION_TIMEOUT_MS,
      '获取微信云存储临时链接超时'
    )

    const file = result.fileList && result.fileList[0]
    if (!file || file.status !== 0 || !file.tempFileURL) {
      throw new Error('获取微信云存储临时链接失败')
    }

    return file.tempFileURL
  }

  async function saveImageAssetRecord(record) {
    try {
      await ensureCollectionExists('ai_image_assets')
      await db.collection('ai_image_assets').add({
        data: record
      })
      return record
    } catch (error) {
      console.warn(`[${tag}] 保存图片资产记录失败:`, error && error.message ? error.message : error)
      return null
    }
  }

  async function handleSaveImageAssetRecord(data) {
    if (!data || typeof data !== 'object') {
      return {
        success: false,
        statusCode: 400,
        error: '缺少图片资产记录数据',
        data: {
          error_message: '缺少图片资产记录数据'
        },
        headers: {}
      }
    }

    const record = {
      ...data,
      provider: 'wechat-cloud',
      created_at: db.serverDate(),
      updated_at: db.serverDate()
    }

    const savedRecord = await saveImageAssetRecord(record)
    if (!savedRecord) {
      return {
        success: true,
        statusCode: 200,
        data: {
          ...record,
          saved: false
        },
        headers: {}
      }
    }

    return {
      success: true,
      statusCode: 200,
      data: savedRecord,
      headers: {},
      error: ''
    }
  }

  async function persistBufferImageToCloud(buffer, options = {}) {
    const extension = options.extension || 'png'
    const cloudPath = buildImageCloudPath(options.userId, options.assetType, extension)

    const uploadResult = await withTimeout(
      cloud.uploadFile({
        cloudPath,
        fileContent: buffer
      }),
      CLOUD_OPERATION_TIMEOUT_MS,
      '上传图片到微信云存储超时'
    )

    const assetRecord = await withTimeout(
      saveImageAssetRecord({
        id: buildAssetId(),
        user_id: options.userId || null,
        asset_type: options.assetType || 'generated',
        file_id: uploadResult.fileID,
        cloud_path: cloudPath,
        provider_image_url: options.sourceUrl || null,
        original_file_name: null,
        file_size: buffer.length,
        width: null,
        height: null,
        provider: 'wechat-cloud',
        source_file_id: options.sourceFileId || null,
        source_url: options.sourceUrl || null,
        prompt: options.prompt || null,
        metadata: options.metadata || null,
        created_at: db.serverDate(),
        updated_at: db.serverDate()
      }),
      15000,
      '保存图片资产记录超时'
    )

    return {
      fileID: uploadResult.fileID,
      assetRecord
    }
  }

  async function persistRemoteImageToCloud(remoteUrl, options = {}) {
    const {buffer, contentType} = await requestBinary(remoteUrl)
    const extension = inferImageExtension(remoteUrl, contentType, tag)

    return withTimeout(
      persistBufferImageToCloud(buffer, {
        ...options,
        extension,
        sourceUrl: remoteUrl
      }),
      CLOUD_OPERATION_TIMEOUT_MS * 2,
      '保存 AI 生成图片到微信云存储超时'
    )
  }

  async function persistProviderImageRecord(remoteUrl, options = {}) {
    try {
      console.log(`[${tag}] 直接使用第三方图片链接（不下载到云存储）:`, remoteUrl)
      
      // 不下载，不保存到云存储，只记录数据库
      const assetRecord = {
        id: buildAssetId(),
        user_id: options.userId || null,
        asset_type: options.assetType || 'generated',
        file_id: '',  // 空的，不保存云存储
        cloud_path: '',
        provider_image_url: remoteUrl,  // 只存第三方链接
        original_file_name: null,
        file_size: null,
        width: null,
        height: null,
        provider: 'wcode',
        source_file_id: options.sourceFileId || null,
        source_url: remoteUrl,
        prompt: options.prompt || null,
        metadata: options.metadata || null,
        created_at: db.serverDate(),
        updated_at: db.serverDate()
      }

      return {
        fileID: '',  // 空的，不返回云存储fileID
        assetRecord: await saveImageAssetRecord(assetRecord)
      }
    } catch (error) {
      console.error(`[${tag}] 记录第三方图片链接失败:`, error)
      
      const assetRecord = {
        id: buildAssetId(),
        user_id: options.userId || null,
        asset_type: options.assetType || 'generated',
        file_id: '',
        cloud_path: '',
        provider_image_url: remoteUrl,
        original_file_name: null,
        file_size: null,
        width: null,
        height: null,
        provider: 'wcode',
        source_file_id: options.sourceFileId || null,
        source_url: remoteUrl,
        prompt: options.prompt || null,
        metadata: options.metadata || null,
        created_at: db.serverDate(),
        updated_at: db.serverDate()
      }

      return {
        fileID: '',
        assetRecord: await saveImageAssetRecord(assetRecord)
      }
    }
  }

  async function prepareVisionSourceImage(sourceFileId) {
    const sourceTempUrl = await getCloudTempFileUrl(sourceFileId)

    return {
      sourceFileId,
      sourceTempUrl,
      fileSize: null,
      normalized: false,
      assetRecord: null
    }
  }

  /**
   * 读取云存储图片并转成 Data URI Base64。
   * Agnes Image 2.5 Flash 的图生图输入支持「公网 HTTPS 图片 URL」或「Data URI Base64」，
   * 云存储临时链接存在过期风险，这里统一转成 Data URI 传参更稳定。
   */
  async function resolveAgnesImageInput(sourceFileId) {
    const downloadRes = await withTimeout(
      cloud.downloadFile({ fileID: sourceFileId }),
      CLOUD_OPERATION_TIMEOUT_MS,
      '下载参考图片超时'
    )
    const buffer = downloadRes.fileContent
    const lower = String(sourceFileId).toLowerCase()
    let mime = 'image/jpeg'
    if (lower.endsWith('.png')) mime = 'image/png'
    else if (lower.endsWith('.webp')) mime = 'image/webp'
    else if (lower.endsWith('.gif')) mime = 'image/gif'
    return `data:${mime};base64,${buffer.toString('base64')}`
  }

  async function handleVisionTransformFromCloud(data) {
    const sourceFileId = data && data.sourceFileId
    const sourceUrl = data && data.sourceUrl
    const prompt = data && data.prompt
    const metadata = (data && data.metadata) || {}
    const size = (data && (data.size || data.imageSize)) || agnesConfig.AGNES_IMAGE_DEFAULT_SIZE
    const ratio = (data && (data.ratio || data.aspectRatio)) || agnesConfig.AGNES_IMAGE_DEFAULT_RATIO
    const extraInputs = Array.isArray(data && (data.imageUrls || data.images))
      ? (data.imageUrls || data.images).filter(Boolean)
      : []

    let agnesImages = []
    let preparedSource = null

    try {
      if (extraInputs.length > 0) {
        for (const item of extraInputs) {
          if (String(item).indexOf('cloud://') === 0) {
            agnesImages.push(await resolveAgnesImageInput(item))
          } else {
            agnesImages.push(String(item))
          }
        }
      } else if (sourceUrl) {
        if (String(sourceUrl).indexOf('cloud://') === 0) {
          preparedSource = await prepareVisionSourceImage(sourceUrl)
          agnesImages.push(await resolveAgnesImageInput(sourceUrl))
        } else {
          agnesImages.push(String(sourceUrl))
        }
      } else if (sourceFileId) {
        preparedSource = await prepareVisionSourceImage(sourceFileId)
        agnesImages.push(await resolveAgnesImageInput(sourceFileId))
      } else {
        return {
          success: false,
          statusCode: 400,
          error: '缺少 sourceFileId 或 sourceUrl',
          data: {
            error_message: '缺少 sourceFileId 或 sourceUrl'
          },
          headers: {}
        }
      }
    } catch (inputError) {
      const inputErrorMessage = inputError && inputError.message ? inputError.message : '读取参考图片失败'
      console.error(`[${tag}] 读取图生图参考图片失败:`, inputErrorMessage)
      return {
        success: false,
        statusCode: 500,
        error: '读取参考图片失败: ' + inputErrorMessage,
        data: {
          error_message: inputErrorMessage
        },
        headers: {}
      }
    }

    console.log(`[${tag}] Agnes 图生图请求:`, {
      model: agnesConfig.AGNES_MODELS.IMAGE,
      size,
      ratio,
      imageCount: agnesImages.length
    })

    // 图生图 = Agnes 图片接口 + extra_body.image（不再需要 tags: ["img2img"] 和旧的 vision 接口）
    const response = await requestAgnesImageAsLegacyResponse({
      prompt,
      size,
      ratio,
      images: agnesImages
    })

    const success =
      response.statusCode >= 200 && response.statusCode < 300 && response.data && response.data.status === 'success'
    const rawErrorMessage = success ? '' : extractErrorMessage(response.data, 'AI 图片编辑失败')
    const errorMessage =
      !success && rawErrorMessage.includes('File size is too small')
        ? '源图片过小，请重新上传更清晰的原图，建议使用相册原图且不超过 4.5 MB。'
        : !success && rawErrorMessage.includes('File size is too large')
          ? `源图片超过 AI 上限，请重新上传不超过 ${formatFileSize(REQUIRED_VISION_SOURCE_BYTES)} 的照片。`
          : rawErrorMessage

    if (!success) {
      return {
        success: false,
        statusCode: response.statusCode,
        error: errorMessage,
        data: response.data,
        headers: response.headers
      }
    }

    const payload = response.data || {}
    const payloadData = payload.data || {}
    const imageUrls = Array.isArray(payloadData.image_urls) ? payloadData.image_urls.filter(Boolean) : []
    const storedResults = await Promise.all(
      imageUrls.map((imageUrl) =>
        persistProviderImageRecord(imageUrl, {
          userId: metadata.userId || null,
          assetType: metadata.assetType || 'vision-transform',
          sourceFileId,
          prompt,
          metadata: {
            ...metadata,
            pageIndex: typeof metadata.pageIndex === 'number' ? metadata.pageIndex : null,
            provider: 'wcode',
            action: 'visionTransformFromCloud'
          }
        })
      )
    )

    const storedAssets = storedResults.map((item) => item.assetRecord).filter(Boolean)

    console.log(`[${tag}] 第三方图片链接:`, imageUrls)
    console.log(`[${tag}] 直接使用第三方链接，不保存到云存储`)

    const returnData = {
      ...payload,
      data: {
        ...payloadData,
        provider_image_urls: imageUrls,
        image_urls: imageUrls,  // 直接返回第三方链接
        stored_assets: storedAssets
      }
    }

    // 如果是用云存储fileId，增加相关信息
    if (sourceFileId && preparedSource) {
      returnData.data.source_file_id = preparedSource.sourceFileId
      returnData.data.original_source_file_id = sourceFileId
      returnData.data.source_asset_normalized = preparedSource.normalized
      returnData.data.source_asset_record = preparedSource.assetRecord
    }

    // 如果是用第三方链接，增加相关信息
    if (sourceUrl) {
      returnData.data.source_url = sourceUrl
    }

    return {
      success: true,
      statusCode: response.statusCode,
      data: returnData,
      headers: response.headers,
      error: ''
    }
  }

  async function handleTextToImageGenerateToCloud(data) {
    const metadata = (data && data.metadata) || {}
    const prompt = data && data.prompt
    const size = (data && (data.size || data.imageSize)) || agnesConfig.AGNES_IMAGE_DEFAULT_SIZE
    const ratio = (data && (data.ratio || data.aspectRatio)) || agnesConfig.AGNES_IMAGE_DEFAULT_RATIO
    const imageInputs = Array.isArray(data && (data.imageUrls || data.images))
      ? (data.imageUrls || data.images).filter(Boolean)
      : []

    if (!prompt || String(prompt).trim().length === 0) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少提示词 prompt',
        data: {
          error_message: '缺少提示词 prompt'
        },
        headers: {}
      }
    }

    let agnesImages = []
    try {
      for (const item of imageInputs) {
        if (String(item).indexOf('cloud://') === 0) {
          agnesImages.push(await resolveAgnesImageInput(item))
        } else {
          agnesImages.push(String(item))
        }
      }
    } catch (inputError) {
      const inputErrorMessage = inputError && inputError.message ? inputError.message : '读取参考图片失败'
      console.error(`[${tag}] 读取生成参考图片失败:`, inputErrorMessage)
      return {
        success: false,
        statusCode: 500,
        error: '读取参考图片失败: ' + inputErrorMessage,
        data: {
          error_message: inputErrorMessage
        },
        headers: {}
      }
    }

    console.log(`[${tag}] Agnes 图片生成请求:`, {
      model: agnesConfig.AGNES_MODELS.IMAGE,
      size,
      ratio,
      imageCount: agnesImages.length
    })

    // 文生图（无参考图）与图生图 / 多图合成（带参考图）共用同一个 Agnes 图片端点
    const response = await requestAgnesImageAsLegacyResponse({
      prompt,
      size,
      ratio,
      images: agnesImages
    })

    const success =
      response.statusCode >= 200 && response.statusCode < 300 && response.data && response.data.status === 'success'
    const errorMessage = success ? '' : extractErrorMessage(response.data, 'AI 文生图失败')

    if (!success) {
      return {
        success: false,
        statusCode: response.statusCode,
        error: errorMessage,
        data: response.data,
        headers: response.headers
      }
    }

    const payload = response.data || {}
    const payloadData = payload.data || {}
    const imageUrls = Array.isArray(payloadData.image_urls) ? payloadData.image_urls.filter(Boolean) : []
    const storedResults = await Promise.all(
      imageUrls.map((imageUrl) =>
        persistProviderImageRecord(imageUrl, {
          userId: metadata.userId || null,
          assetType: metadata.assetType || 'text-to-image',
          sourceFileId: null,
          prompt: data && data.prompt,
          metadata: {
            ...metadata,
            provider: 'wcode',
            action: 'textToImageGenerateToCloud'
          }
        })
      )
    )

    const storedImageIds = imageUrls
    const storedAssets = storedResults.map((item) => item.assetRecord).filter(Boolean)

    return {
      success: true,
      statusCode: response.statusCode,
      data: {
        ...payload,
        data: {
          ...payloadData,
          provider_image_urls: imageUrls,
          image_urls: storedImageIds,
          stored_assets: storedAssets
        }
      },
      headers: response.headers,
      error: ''
    }
  }

  async function getAsyncImageJobRecord(jobId) {
    if (!jobId) {
      return null
    }

    const result = await db.collection(ASYNC_IMAGE_JOB_COLLECTION)
      .where({
        id: jobId
      })
      .limit(1)
      .get()

    if (result.data && result.data.length > 0) {
      return result.data[0]
    }

    try {
      const docResult = await db.collection(ASYNC_IMAGE_JOB_COLLECTION).doc(jobId).get()
      return docResult.data || null
    } catch (error) {
      return null
    }
  }

  async function updateAsyncImageJobRecord(jobId, updates) {
    const jobRecord = await getAsyncImageJobRecord(jobId)
    if (!jobRecord) {
      throw new Error(`图片任务不存在: ${jobId}`)
    }

    const updateData = {
      ...updates,
      updated_at: db.serverDate()
    }

    if (jobRecord.id) {
      await db.collection(ASYNC_IMAGE_JOB_COLLECTION)
        .where({
          id: jobRecord.id
        })
        .update({
          data: updateData
        })
      return
    }

    await db.collection(ASYNC_IMAGE_JOB_COLLECTION)
      .doc(jobRecord._id)
      .update({
        data: updateData
      })
  }

  async function createAsyncImageJobRecord(action, data) {
    await ensureCollectionExists(ASYNC_IMAGE_JOB_COLLECTION)

    const sanitizedData = sanitizeAsyncJobData(data)
    const metadata = sanitizedData.metadata || {}
    const jobRecord = {
      id: buildAsyncImageJobId(),
      action,
      status: 'queued',
      user_id: metadata.userId || null,
      source_file_id: sanitizedData.sourceFileId || null,
      request_data: sanitizedData,
      result_data: null,
      result_headers: {},
      error_message: '',
      status_code: ASYNC_IMAGE_JOB_STATUS_CODE,
      provider: 'wcode',
      created_at: db.serverDate(),
      updated_at: db.serverDate(),
      started_at: null,
      completed_at: null
    }

    await db.collection(ASYNC_IMAGE_JOB_COLLECTION).add({
      data: jobRecord
    })

    return jobRecord
  }

  async function handleGetAsyncImageJob(data) {
    const jobId = data && (data.jobId || data.job_id)
    if (!jobId) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少 jobId',
        data: {
          error_message: '缺少 jobId'
        },
        headers: {}
      }
    }

    const jobRecord = await getAsyncImageJobRecord(jobId)
    if (!jobRecord) {
      return {
        success: false,
        statusCode: 404,
        error: '图片任务不存在',
        data: {
          error_message: '图片任务不存在'
        },
        headers: {}
      }
    }

    if (jobRecord.status === 'success') {
      return {
        success: true,
        statusCode: typeof jobRecord.status_code === 'number' ? jobRecord.status_code : 200,
        data: jobRecord.result_data || {
          status: 'success'
        },
        headers: jobRecord.result_headers || {},
        error: ''
      }
    }

    if (jobRecord.status === 'failed') {
      const errorMessage = jobRecord.error_message || '图片任务处理失败'
      return {
        success: false,
        statusCode: typeof jobRecord.status_code === 'number' ? jobRecord.status_code : 500,
        error: errorMessage,
        data: jobRecord.result_data || {
          error_message: errorMessage
        },
        headers: jobRecord.result_headers || {}
      }
    }

    return {
      success: true,
      statusCode: ASYNC_IMAGE_JOB_STATUS_CODE,
      data: {
        status: jobRecord.status || 'queued',
        async: true,
        job_id: jobId
      },
      headers: {},
      error: ''
    }
  }

  async function processAsyncImageJobById(jobId, options = {}) {
    await ensureCollectionExists(ASYNC_IMAGE_JOB_COLLECTION)
    const forceProcess = !!options.forceProcess

    const jobRecord = await getAsyncImageJobRecord(jobId)
    if (!jobRecord) {
      return {
        success: false,
        statusCode: 404,
        error: '图片任务不存在',
        data: {
          error_message: '图片任务不存在'
        },
        headers: {}
      }
    }

    if (jobRecord.status === 'success' || jobRecord.status === 'failed') {
      return handleGetAsyncImageJob({jobId})
    }

    if (jobRecord.status === 'processing' && !forceProcess) {
      const lastUpdatedAt = toTimestamp(jobRecord.updated_at) || toTimestamp(jobRecord.started_at)
      const staleMs = lastUpdatedAt > 0 ? Date.now() - lastUpdatedAt : 0

      if (staleMs > ASYNC_IMAGE_JOB_STALE_PROCESSING_MS) {
        console.warn(`[${tag}] 检测到僵尸图片任务，自动重试:`, {
          jobId,
          staleMs
        })
        await updateAsyncImageJobRecord(jobId, {
          status: 'queued',
          status_code: ASYNC_IMAGE_JOB_STATUS_CODE,
          error_message: ''
        })
      } else {
        return {
          success: true,
          statusCode: ASYNC_IMAGE_JOB_STATUS_CODE,
          data: {
            status: 'processing',
            async: true,
            job_id: jobId
          },
          headers: {},
          error: ''
        }
      }
    }

    const resolvedJobId = jobRecord.id || jobRecord._id || jobId
    await processAsyncImageJob(resolvedJobId, jobRecord.action, jobRecord.request_data || {})
    return handleGetAsyncImageJob({jobId: resolvedJobId})
  }

  async function handleProcessAsyncImageJob(data) {
    const jobId = data && (data.jobId || data.job_id)
    const forceProcess = !!(data && (data.forceProcess || data.force_process))
    if (!jobId) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少 jobId',
        data: {
          error_message: '缺少 jobId'
        },
        headers: {}
      }
    }

    return processAsyncImageJobById(jobId, {forceProcess})
  }

  async function executeAsyncImageAction(action, data) {
    if (action === 'visionTransformFromCloud') {
      return handleVisionTransformFromCloud(data)
    }

    if (action === 'textToImageGenerateToCloud') {
      return handleTextToImageGenerateToCloud(data)
    }

    if (action === 'visionTransform') {
      // 兼容旧动作名：图生图统一走 Agnes 图片接口（extra_body.image）
      const imageUrl = data && data.image_url
      const prompt = data && data.prompt
      
      if (!imageUrl) {
        return {
          success: false,
          statusCode: 400,
          error: '缺少 image_url',
          data: {
            error_message: '缺少 image_url'
          },
          headers: {}
        }
      }
      
      const response = await requestAgnesImageAsLegacyResponse({
        prompt,
        size: data && data.size,
        ratio: data && data.ratio,
        images: [imageUrl]
      })
      
      const success =
        response.statusCode >= 200 && response.statusCode < 300 && response.data && response.data.status === 'success'
      const errorMessage = success ? '' : extractErrorMessage(response.data, 'AI 图片编辑失败')
      
      if (!success) {
        return {
          success: false,
          statusCode: response.statusCode,
          error: errorMessage,
          data: response.data,
          headers: response.headers
        }
      }
      
      const payload = response.data || {}
      const payloadData = payload.data || {}
      const imageUrls = Array.isArray(payloadData.image_urls) ? payloadData.image_urls.filter(Boolean) : []
      
      return {
        success: true,
        statusCode: response.statusCode,
        data: {
          ...payload,
          data: {
            ...payloadData,
            provider_image_urls: imageUrls,
            image_urls: imageUrls
          }
        },
        headers: response.headers,
        error: ''
      }
    }

    if (action === 'textToImageGenerate') {
      const response = await requestAgnesImageAsLegacyResponse({
        prompt: data && data.prompt,
        size: data && data.size,
        ratio: data && data.ratio,
        images: (data && (data.imageUrls || data.images)) || []
      })
      
      const success =
        response.statusCode >= 200 && response.statusCode < 300 && response.data && response.data.status === 'success'
      const errorMessage = success ? '' : extractErrorMessage(response.data, 'AI 文生图失败')
      
      if (!success) {
        return {
          success: false,
          statusCode: response.statusCode,
          error: errorMessage,
          data: response.data,
          headers: response.headers
        }
      }
      
      const payload = response.data || {}
      const payloadData = payload.data || {}
      const imageUrls = Array.isArray(payloadData.image_urls) ? payloadData.image_urls.filter(Boolean) : []
      
      return {
        success: true,
        statusCode: response.statusCode,
        data: {
          ...payload,
          data: {
            ...payloadData,
            provider_image_urls: imageUrls,
            image_urls: imageUrls
          }
        },
        headers: response.headers,
        error: ''
      }
    }

    throw new Error(`不支持的图片任务动作: ${action}`)
  }

  async function processAsyncImageJob(jobId, action, data) {
    try {
      await updateAsyncImageJobRecord(jobId, {
        status: 'processing',
        status_code: ASYNC_IMAGE_JOB_STATUS_CODE,
        started_at: db.serverDate(),
        error_message: ''
      })

      const result = await executeAsyncImageAction(action, sanitizeAsyncJobData(data))

      if (result && result.success) {
        await updateAsyncImageJobRecord(jobId, {
          status: 'success',
          status_code: typeof result.statusCode === 'number' ? result.statusCode : 200,
          result_data: result.data || null,
          result_headers: result.headers || {},
          error_message: '',
          completed_at: db.serverDate()
        })
        return
      }

      const errorMessage = result && result.error ? result.error : '图片任务处理失败'
      await updateAsyncImageJobRecord(jobId, {
        status: 'failed',
        status_code: result && typeof result.statusCode === 'number' ? result.statusCode : 500,
        result_data: result && result.data ? result.data : {
          error_message: errorMessage
        },
        result_headers: result && result.headers ? result.headers : {},
        error_message: errorMessage,
        completed_at: db.serverDate()
      })
    } catch (error) {
      const errorMessage = error && error.message ? error.message : '图片任务处理异常'
      console.error(`[${tag}] 异步图片任务失败:`, jobId, action, errorMessage)
      try {
        await updateAsyncImageJobRecord(jobId, {
          status: 'failed',
          status_code: 500,
          result_data: {
            error_message: errorMessage
          },
          result_headers: {},
          error_message: errorMessage,
          completed_at: db.serverDate()
        })
      } catch (updateError) {
        console.error(`[${tag}] 图片任务失败状态回写异常:`, jobId, updateError && updateError.message ? updateError.message : updateError)
      }
    }
  }

  function submitAsyncImageJob(action, data) {
    return createAsyncImageJobRecord(action, data)
      .then((jobRecord) => {
        return {
          success: true,
          statusCode: ASYNC_IMAGE_JOB_STATUS_CODE,
          data: {
            status: 'queued',
            async: true,
            job_id: jobRecord.id
          },
          headers: {},
          error: ''
        }
      })
      .catch((error) => {
        const errorMessage = error && error.message ? error.message : '创建图片任务失败'
        const response = {
          success: false,
          statusCode: 500,
          error: errorMessage,
          data: {
            error_message: errorMessage
          },
          headers: {}
        }

        return response
      })
  }

  function handleProxyAction(action, data) {
    if (action === 'getAsyncImageJob') {
      return handleGetAsyncImageJob(data)
    }

    if (action === 'processAsyncImageJob') {
      return handleProcessAsyncImageJob(data)
    }

    if (action === 'saveImageAssetRecord') {
      return handleSaveImageAssetRecord(data)
    }

    if (action === 'visionTransformFromCloud') {
      return handleVisionTransformFromCloud(data)
    }

    if (action === 'textToImageGenerateToCloud') {
      return handleTextToImageGenerateToCloud(data)
    }

    return (async () => {
      if (!action || !ACTION_CONFIG[action]) {
        const error = `不支持的代理动作: ${action || 'empty'}`
        return {
          success: false,
          statusCode: 400,
          error,
          data: {
            error_message: error
          },
          headers: {}
        }
      }

      if (!API_KEY) {
        const error = 'AI API 密钥缺失'
        return {
          success: false,
          statusCode: 500,
          error,
          data: {
            error_message: error
          },
          headers: {}
        }
      }

      try {
        const config = ACTION_CONFIG[action]
        const response = await requestJson(
          config.url,
          data,
          {
            Authorization: `Bearer ${API_KEY}`
          },
          tag
        )

        const success = response.statusCode >= 200 && response.statusCode < 300
        const errorMessage = success ? '' : extractErrorMessage(response.data, 'AI 代理请求失败')

        console.log(`[${tag}] 请求完成:`, {
          action,
          statusCode: response.statusCode,
          success
        })

        return {
          success,
          statusCode: response.statusCode,
          data: response.data,
          headers: response.headers,
          error: errorMessage
        }
      } catch (error) {
        const errorMessage = error && error.message ? error.message : 'AI 代理请求异常'
        console.error(`[${tag}] 请求失败:`, action, errorMessage)

        return {
          success: false,
          statusCode: 500,
          error: errorMessage,
          data: {
            error_message: errorMessage
          },
          headers: {}
        }
      }
    })()
  }

  async function handleSubmitTtsJob(data) {
    const {
      text,
      model = 'mimo-v2.5-tts',
      file_format = 'wav',
      timbre,
      cacheKey,
      saveToCloud,
      userId,
      voiceStyle,
      stylePrompt,
      cloneAudioFileID
    } = data

    const isVoiceClone = !!cloneAudioFileID
    const effectiveModel = isVoiceClone ? MIMO_TTS_MODELS.VOICE_CLONE : model
    const mimoVoice = isVoiceClone ? null : (timbre || MIMO_VOICES.BINGTANG)

    console.log(`[${tag}] TTS Job 提交，模型:`, effectiveModel, ', 克隆:', isVoiceClone, ', 音色:', mimoVoice, ', 文本长度:', text ? text.length : 0)

    if (!text) {
      return { success: false, statusCode: 400, error: '缺少文本内容', data: { error_message: '缺少文本内容' }, headers: {} }
    }

    if (text.length > 0 && saveToCloud && cacheKey) {
      try {
        const cachedResult = await withTimeout(
          db.collection('tts_cache').where({ cacheKey }).limit(1).get(),
          CLOUD_OPERATION_TIMEOUT_MS, '查询缓存超时'
        )
        if (cachedResult.data && cachedResult.data.length > 0) {
          const cached = cachedResult.data[0]
          console.log(`[${tag}] 缓存命中`)
          return { success: true, statusCode: 200, data: { status: 'completed', result: { audio_file_temp_url: cached.cloudFileURL, from_cache: true, model: cached.model, voice: cached.voice } }, headers: {} }
        }
      } catch (e) {
        console.warn(`[${tag}] 缓存查询失败:`, e.message)
      }
    }

    const jobId = buildAssetId('tts')
    await ensureCollectionExists('tts_jobs')
    await db.collection('tts_jobs').add({
      data: {
        _id: jobId,
        status: 'pending',
        text, model: effectiveModel, voice: mimoVoice, file_format,
        cloneAudioFileID, isVoiceClone, cacheKey, saveToCloud, userId,
        voiceStyle, stylePrompt,
        created_at: new Date(),
        result: null,
        error: null
      }
    })

    console.log(`[${tag}] TTS Job 已创建:`, jobId)
    return { success: true, statusCode: 200, data: { status: 'pending', jobId }, headers: {} }
  }

  async function handleGetTtsJobResult(data) {
    const { jobId } = data
    if (!jobId) {
      return { success: false, statusCode: 400, error: '缺少 jobId', data: { error_message: '缺少 jobId' }, headers: {} }
    }

    try {
      const jobDoc = await db.collection('tts_jobs').doc(jobId).get()
      if (!jobDoc.data) {
        return { success: false, statusCode: 404, error: '任务不存在', data: { error_message: '任务不存在' }, headers: {} }
      }

      const job = jobDoc.data
      if (job.status === 'pending') {
        await processTtsJob(jobId, job)
        const updatedDoc = await db.collection('tts_jobs').doc(jobId).get()
        const updated = updatedDoc.data
        return { success: true, statusCode: 200, data: { status: updated.status, result: updated.result, error: updated.error }, headers: {} }
      }

      return { success: true, statusCode: 200, data: { status: job.status, result: job.result, error: job.error }, headers: {} }
    } catch (e) {
      console.error(`[${tag}] 查询TTS Job失败:`, e.message)
      return { success: false, statusCode: 500, error: e.message, data: { error_message: e.message }, headers: {} }
    }
  }

  async function processTtsJob(jobId, job) {
    var jobRequestId = generateRequestId('tts_job_' + jobId.substring(0, 8))
    var startTime = Date.now()

    try {
      await db.collection('tts_jobs').doc(jobId).update({ data: { status: 'processing' } })

      var text = job.text
      var model = job.model || MIMO_TTS_MODELS.STANDARD
      var voice = job.voice || MIMO_VOICES.BINGTANG
      var file_format = job.file_format || 'wav'
      var cloneAudioFileID = job.cloneAudioFileID
      var isVoiceClone = !!cloneAudioFileID
      var cacheKey = job.cacheKey
      var saveToCloud = !!job.saveToCloud
      var userId = job.userId || 'guest'
      var voiceStyle = job.voiceStyle || job.stylePrompt || '用自然流畅的语调朗读以下文本'

      logTtsRequest(jobRequestId, {
        model: model,
        voice: voice,
        isVoiceClone: isVoiceClone,
        text: text,
        saveToCloud: saveToCloud,
        userId: userId,
        status: 'job_started'
      })

      if (!text || text.trim().length === 0) {
        throw new Error('TTS 任务文本为空')
      }

      var mimoFormat = file_format === 'pcm16' ? 'pcm16' : 'wav'
      var textChunks = splitTextForTts(text, MIMO_TEXT_CHUNK_SIZE)
      console.log('[' + tag + '] processTtsJob 文本分段:', textChunks.length, '段, requestId:', jobRequestId)

      var cloneAudioBase64 = null
      if (isVoiceClone && cloneAudioFileID) {
        try {
          var fileRes = await cloud.downloadFile({ fileID: cloneAudioFileID })
          cloneAudioBase64 = fileRes.fileContent.toString('base64')
          if (cloneAudioBase64.length > 20 * 1024 * 1024) {
            throw new Error('克隆音频样本过大')
          }
          console.log('[' + tag + '] 克隆音频样本下载完成，base64长度:', cloneAudioBase64.length)
        } catch (dlErr) {
          throw new Error('下载克隆音频样本失败: ' + dlErr.message)
        }
      }

      var allAudioBuffers = []

      for (var i = 0; i < textChunks.length; i++) {
        var chunk = textChunks[i]
        var requestData
        if (isVoiceClone) {
          // VoiceClone 文档：参考音频以 Data URI 放在 audio.voice；user 消息是风格指令，assistant 消息是要朗读的文本
          requestData = {
            model: model,
            messages: [{ role: 'user', content: voiceStyle }, { role: 'assistant', content: chunk }],
            audio: { format: mimoFormat, voice: buildMimoAudioDataUri(cloneAudioBase64, cloneAudioFileID) }
          }
        } else if (model === MIMO_TTS_MODELS.VOICE_DESIGN) {
          // VoiceDesign 文档：user 消息是音色描述，assistant 消息是要朗读的文本
          requestData = {
            model: model,
            messages: [{ role: 'user', content: voiceStyle }, { role: 'assistant', content: chunk }],
            audio: { format: mimoFormat, optimize_text_preview: true }
          }
        } else {
          requestData = { model: model, messages: [{ role: 'user', content: voiceStyle }, { role: 'assistant', content: chunk }], audio: { format: mimoFormat, voice: voice } }
        }

        var response = await mimoTtsRequest(requestData)
        var parsed = parseMimoTtsResponse(response)
        if (!parsed.success) {
          throw new Error('TTS 分段合成失败 (段 ' + (i + 1) + '/' + textChunks.length + '): ' + parsed.errorMessage)
        }
        allAudioBuffers.push(Buffer.from(parsed.audioBase64, 'base64'))
        console.log('[' + tag + '] Job 分段合成完成 ' + (i + 1) + '/' + textChunks.length)
      }

      var audioUrl = ''
      var cloudFilePath = ''
      var cloudFileURL = ''

      if (allAudioBuffers.length > 0) {
        var merged = allAudioBuffers.length === 1 ? allAudioBuffers[0] : Buffer.concat(allAudioBuffers)
        if (saveToCloud) {
          var ttsKey = 'mimo_' + (isVoiceClone ? 'clone' : 'std') + '_' + (voice || 'clone') + '_' + Date.now() + '.wav'
          cloudFilePath = 'tts-audio/' + ttsKey
          var uploadRes = await cloud.uploadFile({ cloudPath: cloudFilePath, fileContent: merged })
          cloudFileURL = uploadRes.fileID
          try {
            var tempUrlRes = await cloud.getTempFileURL({ fileList: [cloudFileURL] })
            audioUrl = (tempUrlRes.fileList && tempUrlRes.fileList[0] && tempUrlRes.fileList[0].tempFileURL) || cloudFileURL
          } catch (urlErr) {
            console.warn('[' + tag + '] 获取临时 URL 失败:', urlErr.message)
            audioUrl = cloudFileURL
          }

          if (cacheKey) {
            await ensureCollectionExists('tts_cache')
            await db.collection('tts_cache').add({ data: { cacheKey: cacheKey, text: (text || '').substring(0, 200), cloudFilePath: cloudFilePath, cloudFileURL: cloudFileURL, fileSize: merged.length, model: model, voice: voice, isVoiceClone: isVoiceClone, createdAt: new Date() } })
          }
        }
      }

      var totalElapsed = Date.now() - startTime
      var result = { audio_file_temp_url: audioUrl, audio_file_cloud_path: cloudFilePath, audio_file_cloud_url: cloudFileURL, from_cache: false, model: model, voice: voice, format: mimoFormat, text_length: (text || '').length, chunk_count: textChunks.length, is_voice_clone: isVoiceClone, request_id: jobRequestId, total_elapsed_ms: totalElapsed, total_size: merged ? merged.length : 0 }

      await db.collection('tts_jobs').doc(jobId).update({ data: { status: 'completed', result: result } })
      console.log('[' + tag + '] TTS Job 完成:', jobId, ', requestId:', jobRequestId, ', 耗时:', totalElapsed + 'ms')
    } catch (e) {
      var errMsg = (e && e.message) ? e.message : '未知错误'
      console.error('[' + tag + '] TTS Job 失败:', jobId, e.message, ', requestId:', jobRequestId)
      logTtsRequest(jobRequestId, { model: (job && job.model) || 'unknown', voice: (job && job.voice) || 'unknown', isVoiceClone: !!(job && job.cloneAudioFileID), status: 'job_failed' }, { errorMessage: errMsg })
      await db.collection('tts_jobs').doc(jobId).update({ data: { status: 'failed', error: errMsg, error_code: 'TTS_JOB_FAILED' } }).catch(function() {})
    }
  }

  function handleEvent(event) {
    const action = event && event.action
    const data = event && event.data
    console.log(`[${tag}] 收到请求:`, {
      action,
      hasData: !!data
    })

    if (action === 'getAsyncImageJob') {
      return handleGetAsyncImageJob(data)
    }

    if (isAsyncImageAction(action) && data && data.asyncMode) {
      return submitAsyncImageJob(action, data)
    }

    return handleProxyAction(action, data)
  }

  async function getOrCreateConversation(userId, conversationId) {
    await ensureCollectionExists(CONVERSATION_COLLECTION)
    
    if (conversationId) {
      var result = await db.collection(CONVERSATION_COLLECTION).where({ id: conversationId }).limit(1).get()
      if (result.data && result.data.length > 0) {
        return result.data[0]
      }
      result = await db.collection(CONVERSATION_COLLECTION).where({ _id: conversationId }).limit(1).get()
      if (result.data && result.data.length > 0) {
        return result.data[0]
      }
    }
    
    const newConversation = {
      id: buildAssetId('conv'),
      user_id: userId,
      title: '新对话',
      created_at: db.serverDate(),
      updated_at: db.serverDate()
    }
    
    const addResult = await db.collection(CONVERSATION_COLLECTION).add({
      data: newConversation
    })
    
    return Object.assign({}, newConversation, { _id: addResult._id })
  }

  async function saveConversationMessage(conversationId, role, content) {
    await ensureCollectionExists(CONVERSATION_MESSAGES_COLLECTION)
    
    const message = {
      id: buildAssetId('msg'),
      conversation_id: conversationId,
      role: role,
      content: content,
      created_at: db.serverDate()
    }
    
    await db.collection(CONVERSATION_MESSAGES_COLLECTION).add({
      data: message
    })
    
    return message
  }

  async function getConversationHistory(conversationId, limit = 20) {
    await ensureCollectionExists(CONVERSATION_MESSAGES_COLLECTION)
    
    const result = await db.collection(CONVERSATION_MESSAGES_COLLECTION)
      .where({ conversation_id: conversationId })
      .orderBy('created_at', 'asc')
      .limit(limit)
      .get()
    
    return (result.data || []).map(msg => ({
      role: msg.role,
      content: msg.content
    }))
  }

  async function handleStreamChat(data) {
    const { messages, temperature = 0.7, conversation_id, user_id, save_conversation = true } = data
    const model = agnesConfig.AGNES_MODELS.TEXT
    
    console.log('[StreamChat] 开始处理请求:', {
      userId: user_id,
      conversationId: conversation_id,
      messageCount: messages ? messages.length : 0,
      model: model
    })
    
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少消息内容',
        data: { error_message: '缺少消息内容' }
      }
    }
    
    try {
      const conversation = conversation_id ? 
        await getOrCreateConversation(user_id, conversation_id) : null
      
      let historyMessages = []
      if (conversation) {
        historyMessages = await getConversationHistory(conversation.id)
      }
      
      let allMessages = []
      if (historyMessages.length > 0) {
        const systemMsg = messages.find(m => m.role === 'system')
        const lastUserMsg = [...messages].reverse().find(m => m.role === 'user')
        if (systemMsg) allMessages.push(systemMsg)
        allMessages = allMessages.concat(historyMessages)
        if (lastUserMsg) allMessages.push(lastUserMsg)
      } else {
        allMessages = messages
      }
      
      console.log('[StreamChat] 调用 Agnes 文本模型:', model, '，消息总数:', allMessages.length)

      // 文本模型统一使用 agnes-3.0-flash（Agnes Chat Completions 与 OpenAI 协议兼容）
      const requestData = {
        model: model,
        messages: allMessages,
        temperature: temperature
      }

      const chatResult = await agnesClient.chatCompletion({
        messages: requestData.messages,
        temperature: requestData.temperature,
        maxTokens: data.max_tokens || data.maxTokens
      })

      if (!chatResult.content) {
        console.error('[StreamChat] Agnes 文本模型返回异常:', chatResult.statusCode, chatResult.error)
        return {
          success: false,
          statusCode: chatResult.statusCode || 500,
          error: chatResult.error || 'AI 服务请求失败',
          data: {
            error_message: chatResult.error || 'AI 服务请求失败',
            error_code: 'STREAM_CHAT_API_ERROR'
          }
        }
      }

      const fullResponse = chatResult.content
      const chunks = [
        {
          content: fullResponse,
          done: false
        }
      ]

      console.log('[StreamChat] AI 接口调用成功，响应长度:', fullResponse.length)
      
      if (save_conversation && conversation) {
        const lastUserMessage = messages.find(m => m.role === 'user')
        if (lastUserMessage) {
          await saveConversationMessage(conversation.id, 'user', lastUserMessage.content)
        }
        await saveConversationMessage(conversation.id, 'assistant', fullResponse)
        console.log('[StreamChat] 对话已保存到数据库')
      }
      
      return {
        success: true,
        statusCode: 200,
        data: {
          content: fullResponse,
          chunks: chunks,
          conversation_id: conversation ? conversation.id : null
        }
      }
    } catch (error) {
      console.error('[StreamChat] 处理失败:', {
        error: error.message,
        stack: error.stack,
        data: JSON.stringify(data)
      })
      
      return {
        success: false,
        statusCode: 500,
        error: 'AI 服务处理失败：' + error.message,
        data: { 
          error_message: error.message,
          error_code: error.code || 'STREAM_CHAT_ERROR'
        }
      }
    }
  }

  async function handleGetConversations(data) {
    const { user_id, limit = 20 } = data
    
    await ensureCollectionExists(CONVERSATION_COLLECTION)
    
    const result = await db.collection(CONVERSATION_COLLECTION)
      .where({ user_id: user_id })
      .orderBy('updated_at', 'desc')
      .limit(limit)
      .get()
    
    return {
      success: true,
      statusCode: 200,
      data: {
        conversations: result.data || []
      }
    }
  }

  async function handleGetConversationMessages(data) {
    const { conversation_id, limit = 50 } = data
    
    var conv = await getOrCreateConversation(null, conversation_id)
    var realConvId = conv ? (conv.id || conversation_id) : conversation_id
    const messages = await getConversationHistory(realConvId, limit)
    
    return {
      success: true,
      statusCode: 200,
      data: {
        messages: messages
      }
    }
  }

  async function handleCreateConversation(data) {
    const { user_id, title = '新对话' } = data
    
    try {
      await ensureCollectionExists(CONVERSATION_COLLECTION)
      
      const conversation = {
        id: buildAssetId('conv'),
        user_id: user_id,
        title: title,
        status: 'active',
        lastMessage: '',
        lastMessageTime: db.serverDate(),
        messageCount: 0,
        created_at: db.serverDate(),
        updated_at: db.serverDate()
      }
      
      const addResult = await db.collection(CONVERSATION_COLLECTION).add({
        data: conversation
      })
      
      return {
        success: true,
        statusCode: 200,
        data: {
          conversation: Object.assign({}, conversation, { _id: addResult._id })
        }
      }
    } catch (err) {
      console.error(`[${tag}] 创建对话失败:`, err)
      return {
        success: false,
        statusCode: 500,
        error: '创建对话失败',
        data: {
          error_message: err.message || '创建对话失败'
        }
      }
    }
  }

  async function handleUpdateConversation(data) {
    const { conversation_id, title, status } = data
    
    try {
      await ensureCollectionExists(CONVERSATION_COLLECTION)
      
      const updateData = {
        updated_at: db.serverDate()
      }
      
      if (title !== undefined) {
        updateData.title = title
      }
      if (status !== undefined) {
        updateData.status = status
      }
      
      var convResult = await db.collection(CONVERSATION_COLLECTION).where({ id: conversation_id }).limit(1).get()
      if (!convResult.data || convResult.data.length === 0) {
        convResult = await db.collection(CONVERSATION_COLLECTION).where({ _id: conversation_id }).limit(1).get()
      }
      if (convResult.data && convResult.data.length > 0) {
        var docId = convResult.data[0]._id
        await db.collection(CONVERSATION_COLLECTION).doc(docId).update({
          data: updateData
        })
      }
      
      return {
        success: true,
        statusCode: 200,
        data: {
          updated: true
        }
      }
    } catch (err) {
      console.error(`[${tag}] 更新对话失败:`, err)
      return {
        success: false,
        statusCode: 500,
        error: '更新对话失败',
        data: {
          error_message: err.message || '更新对话失败'
        }
      }
    }
  }

  async function handleDeleteConversation(data) {
    const { conversation_id } = data
    
    try {
      await ensureCollectionExists(CONVERSATION_MESSAGES_COLLECTION)
      await ensureCollectionExists(CONVERSATION_COLLECTION)
      
      var convResult = await db.collection(CONVERSATION_COLLECTION).where({ id: conversation_id }).limit(1).get()
      if (!convResult.data || convResult.data.length === 0) {
        convResult = await db.collection(CONVERSATION_COLLECTION).where({ _id: conversation_id }).limit(1).get()
      }
      var docId = conversation_id
      var realConvId = conversation_id
      if (convResult.data && convResult.data.length > 0) {
        docId = convResult.data[0]._id
        realConvId = convResult.data[0].id || conversation_id
      }
      
      const messagesResult = await db.collection(CONVERSATION_MESSAGES_COLLECTION)
        .where({ conversation_id: realConvId })
        .get()
      
      if (messagesResult.data && messagesResult.data.length > 0) {
        const deletePromises = messagesResult.data.map(msg => {
          return db.collection(CONVERSATION_MESSAGES_COLLECTION).doc(msg._id).remove()
        })
        await Promise.all(deletePromises)
      }
      
      await db.collection(CONVERSATION_COLLECTION).doc(docId).remove()
      
      return {
        success: true,
        statusCode: 200,
        data: {
          deleted: true
        }
      }
    } catch (err) {
      console.error(`[${tag}] 删除对话失败:`, err)
      return {
        success: false,
        statusCode: 500,
        error: '删除对话失败',
        data: {
          error_message: err.message || '删除对话失败'
        }
      }
    }
  }

  async function handleSaveMessages(data) {
    const { conversation_id, messages } = data
    
    try {
      await ensureCollectionExists(CONVERSATION_MESSAGES_COLLECTION)
      await ensureCollectionExists(CONVERSATION_COLLECTION)
      
      if (!messages || messages.length === 0) {
        return { success: true, statusCode: 200, data: { saved_count: 0 } }
      }
      
      var conv = await getOrCreateConversation(null, conversation_id)
      var realConvId = conv ? (conv.id || conversation_id) : conversation_id
      
      const batchSize = 10
      let saved_count = 0
      let lastMessage = ''
      
      for (let i = 0; i < messages.length; i += batchSize) {
        const batch = messages.slice(i, i + batchSize)
        const items = batch.map(function (msg) {
          lastMessage = msg.content
          return {
            id: buildAssetId('msg'),
            conversation_id: realConvId,
            role: msg.role,
            content: msg.content,
            created_at: db.serverDate()
          }
        })
        
        await db.collection(CONVERSATION_MESSAGES_COLLECTION).add({ data: items })
        saved_count += items.length
      }
      
      if (conv && conv._id) {
        await db.collection(CONVERSATION_COLLECTION).doc(conv._id).update({
          data: {
            lastMessage: lastMessage,
            lastMessageTime: db.serverDate(),
            updated_at: db.serverDate()
          }
        })
      }
      
      return {
        success: true,
        statusCode: 200,
        data: { saved_count: saved_count }
      }
    } catch (err) {
      console.error(`[${tag}] 保存消息失败:`, err)
      return {
        success: false,
        statusCode: 500,
        error: '保存消息失败',
        data: { error_message: err.message || '保存消息失败' }
      }
    }
  }

  async function handleDeleteMessages(data) {
    const { conversation_id, message_ids } = data
    
    try {
      await ensureCollectionExists(CONVERSATION_MESSAGES_COLLECTION)
      await ensureCollectionExists(CONVERSATION_COLLECTION)
      
      if (!message_ids || !Array.isArray(message_ids) || message_ids.length === 0) {
        return { success: false, statusCode: 400, error: '缺少消息ID', data: { error_message: '缺少 message_ids 参数' } }
      }
      
      var conv = await getOrCreateConversation(null, conversation_id)
      var realConvId = conv ? (conv.id || conversation_id) : conversation_id
      
      var deleted_count = 0
      
      var existingMessages = await db.collection(CONVERSATION_MESSAGES_COLLECTION)
        .where({ conversation_id: realConvId })
        .field({ id: true, _id: true })
        .get()
      
      var idToDocId = {}
      if (existingMessages.data) {
        existingMessages.data.forEach(function (msg) {
          if (msg.id) {
            idToDocId[msg.id] = msg._id
          }
        })
      }
      
      for (var i = 0; i < message_ids.length; i++) {
        var docId = idToDocId[message_ids[i]]
        if (docId) {
          try {
            await db.collection(CONVERSATION_MESSAGES_COLLECTION).doc(docId).remove()
            deleted_count++
          } catch (err) {
            console.warn(`[${tag}] 删除消息 ${message_ids[i]} 失败:`, err.message)
          }
        }
      }
      
      if (conv && conv._id) {
        var remaining = await db.collection(CONVERSATION_MESSAGES_COLLECTION)
          .where({ conversation_id: realConvId })
          .limit(1)
          .get()
        
        var lastMsgRemaining = remaining.data && remaining.data.length > 0 ? remaining.data[0].content : ''
        await db.collection(CONVERSATION_COLLECTION).doc(conv._id).update({
          data: {
            lastMessage: lastMsgRemaining,
            lastMessageTime: db.serverDate(),
            updated_at: db.serverDate()
          }
        })
      }
      
      return {
        success: true,
        statusCode: 200,
        data: { deleted_count: deleted_count }
      }
    } catch (err) {
      console.error(`[${tag}] 删除消息失败:`, err)
      return {
        success: false,
        statusCode: 500,
        error: '删除消息失败',
        data: { error_message: err.message || '删除消息失败' }
      }
    }
  }

  async function handleSearchConversations(data) {
    const { user_id, keyword, limit = 20 } = data
    
    try {
      await ensureCollectionExists(CONVERSATION_COLLECTION)
      
      const result = await db.collection(CONVERSATION_COLLECTION)
        .where({
          user_id: user_id,
          title: db.RegExp({
            regexp: keyword,
            options: 'i'
          })
        })
        .orderBy('updated_at', 'desc')
        .limit(limit)
        .get()
      
      return {
        success: true,
        statusCode: 200,
        data: {
          conversations: result.data || []
        }
      }
    } catch (err) {
      console.error(`[${tag}] 搜索对话失败:`, err)
      return {
        success: false,
        statusCode: 500,
        error: '搜索对话失败',
        data: {
          error_message: err.message || '搜索对话失败'
        }
      }
    }
  }

  async function handleRecognizeVoiceWithFileID(data) {
    const { fileID, model = 'paraformer-v2', fileFormat } = data
    
    console.log(`[${tag}] 开始通过 fileID 进行语音识别，模型:`, model)
    
    if (!fileID) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少 fileID',
        data: {
          error_message: '缺少 fileID 参数'
        }
      }
    }
    
    try {
      // 1. 通过 fileID 获取临时下载链接
      console.log(`[${tag}] 获取云存储临时链接，fileID:`, fileID)
      const tempUrlResult = await withTimeout(
        cloud.getTempFileURL({
          fileList: [fileID]
        }),
        CLOUD_OPERATION_TIMEOUT_MS,
        '获取云存储临时链接超时'
      )
      
      const file = tempUrlResult.fileList && tempUrlResult.fileList[0]
      if (!file || file.status !== 0 || !file.tempFileURL) {
        throw new Error('获取云存储临时链接失败: ' + (file && file.statusMessage ? file.statusMessage : '未知错误'))
      }
      
      const tempFileURL = file.tempFileURL
      console.log(`[${tag}] 获取临时链接成功，开始调用 ASR API`)
      
      // 2. 调用 ASR API
      const requestData = {
        file: tempFileURL,
        model: model
      }
      
      if (fileFormat) {
        requestData.file_format = fileFormat
      }
      
      const response = await requestJson(
        ACTION_CONFIG.audioToText.url,
        requestData,
        {
          Authorization: `Bearer ${API_KEY}`
        },
        tag,
        120000
      )
      
      const success = response.statusCode >= 200 && response.statusCode < 300 && response.data && response.data.status === 'success'
      const errorMessage = success ? '' : extractErrorMessage(response.data, '语音识别失败')
      
      console.log(`[${tag}] ASR API 调用完成:`, { success, statusCode: response.statusCode })
      
      // 3. 清理云存储文件（可选）
      try {
        await cloud.deleteFile({
          fileList: [fileID]
        })
        console.log(`[${tag}] 已清理临时音频文件`)
      } catch (cleanupErr) {
        console.warn(`[${tag}] 清理临时文件失败（不影响识别结果）:`, cleanupErr.message)
      }
      
      return {
        success,
        statusCode: response.statusCode,
        data: response.data || { status: 'failed', error_message: errorMessage },
        headers: response.headers || {},
        error: errorMessage
      }
    } catch (error) {
      const errorMessage = error && error.message ? error.message : '语音识别请求异常'
      console.error(`[${tag}] 语音识别失败:`, errorMessage)
      
      return {
        success: false,
        statusCode: 500,
        error: errorMessage,
        data: {
          error_message: errorMessage
        }
      }
    }
  }

  async function handleAudioToText(data) {
    const { file, model = 'paraformer-v2', file_format } = data
    
    console.log(`[${tag}] 开始语音识别，模型:`, model, ', 文件格式:', file_format || '自动检测')
    
    if (!file) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少音频文件',
        data: {
          error_message: '缺少音频文件参数 file'
        }
      }
    }
    
    try {
      const requestData = {
        file: file,
        model: model
      }
      
      if (file_format) {
        requestData.file_format = file_format
      }
      
      console.log(`[${tag}] 调用 ASR API...`)
      const response = await requestJson(
        ACTION_CONFIG.audioToText.url,
        requestData,
        {
          Authorization: `Bearer ${API_KEY}`
        },
        tag,
        120000
      )
      
      const success = response.statusCode >= 200 && response.statusCode < 300 && response.data && response.data.status === 'success'
      const errorMessage = success ? '' : extractErrorMessage(response.data, '语音识别失败')
      
      console.log(`[${tag}] ASR API 调用完成:`, { success, statusCode: response.statusCode })
      
      return {
        success,
        statusCode: response.statusCode,
        data: response.data || { status: 'failed', error_message: errorMessage },
        headers: response.headers || {},
        error: errorMessage
      }
    } catch (error) {
      const errorMessage = error && error.message ? error.message : '语音识别请求异常'
      console.error(`[${tag}] 语音识别失败:`, errorMessage)
      
      return {
        success: false,
        statusCode: 500,
        error: errorMessage,
        data: {
          error_message: errorMessage
        }
      }
    }
  }

  var _activeMimoRequests = 0
  var _mimoRequestQueue = []

  function acquireMimoRequestSlot(timeoutMs) {
    var maxConcurrent = MIMO_CONCURRENCY.MAX_CONCURRENT_REQUESTS || 5
    var timeout = timeoutMs || MIMO_CONCURRENCY.QUEUE_TIMEOUT_MS || 300000

    return new Promise(function(resolve, reject) {
      if (_activeMimoRequests < maxConcurrent) {
        _activeMimoRequests++
        console.log('[MIMO-QUEUE] 获取请求槽位，当前并发:', _activeMimoRequests, '/', maxConcurrent)
        resolve({ release: function() { _activeMimoRequests = Math.max(0, _activeMimoRequests - 1); processMimoQueue() } })
        return
      }

      var timeoutId = setTimeout(function() {
        var idx = _mimoRequestQueue.indexOf(entry)
        if (idx >= 0) _mimoRequestQueue.splice(idx, 1)
        reject(new Error('MiMo 请求队列超时，请稍后重试'))
      }, timeout)

      var entry = { resolve: resolve, reject: reject, timeoutId: timeoutId }
      _mimoRequestQueue.push(entry)
      console.log('[MIMO-QUEUE] 加入请求队列，位置:', _mimoRequestQueue.length, '当前并发:', _activeMimoRequests)
    })
  }

  function processMimoQueue() {
    while (_mimoRequestQueue.length > 0 && _activeMimoRequests < (MIMO_CONCURRENCY.MAX_CONCURRENT_REQUESTS || 5)) {
      var entry = _mimoRequestQueue.shift()
      clearTimeout(entry.timeoutId)
      _activeMimoRequests++
      console.log('[MIMO-QUEUE] 从队列中处理请求，当前并发:', _activeMimoRequests)
      entry.resolve({ release: function() { _activeMimoRequests = Math.max(0, _activeMimoRequests - 1); processMimoQueue() } })
    }
  }

  function logTtsRequest(requestId, params, performance) {
    console.log(JSON.stringify({
      type: 'TTS_REQUEST',
      requestId: requestId,
      timestamp: new Date().toISOString(),
      userId: params.userId || 'guest',
      model: params.model,
      voice: params.voice || 'clone',
      isVoiceClone: !!params.cloneAudioFileID,
      textLength: params.text ? params.text.length : 0,
      chunkCount: params.chunkCount || 0,
      saveToCloud: !!params.saveToCloud,
      performance: performance || {},
      status: params.status || 'pending'
    }))
  }

  async function mimoTtsRequest(requestData) {
    var mimoApiKey = getMimoApiKey()
    if (!mimoApiKey) {
      console.error('[mimoTtsRequest] MiMo API Key 为空！请检查 tts-config.json 和环境变量配置')
      return {
        statusCode: 401,
        data: { error: { code: 'NO_API_KEY', message: 'MiMo API Key 未配置，请在云开发环境变量或 tts-config.json 中配置 MIMO_API_KEY' } },
        headers: {}
      }
    }

    var requestId = generateRequestId('mimo_tts')
    console.log('[mimoTtsRequest] 开始请求:', requestId, '模型:', requestData.model, '音色:', (requestData.audio && requestData.audio.voice))

    var lastError = null
    var startTime = Date.now()

    for (var attempt = 0; attempt < MIMO_MAX_RETRIES; attempt++) {
      try {
        console.log('[mimoTtsRequest] 第 ' + (attempt + 1) + '/' + MIMO_MAX_RETRIES + ' 次请求, requestId:', requestId)
        var response = await requestJson(
          ACTION_CONFIG.textToAudio.url,
          requestData,
          { 'api-key': mimoApiKey },
          tag,
          MIMO_TTS_TIMEOUT_MS
        )

        var elapsed = Date.now() - startTime
        console.log('[mimoTtsRequest] 响应, requestId:', requestId, 'statusCode:', response.statusCode, '耗时:', elapsed + 'ms')

        if (response.statusCode === 429 || response.statusCode >= 500 || response.statusCode === 408) {
          var delay = getRetryDelay(attempt)
          console.warn('[mimoTtsRequest] 返回 ' + response.statusCode + '，requestId:', requestId, delay + 'ms 后重试')
          lastError = response
          if (attempt < MIMO_MAX_RETRIES - 1) {
            await new Promise(function(resolve) { setTimeout(resolve, delay) })
            continue
          }
        }

        response._requestId = requestId
        response._elapsed = elapsed
        return response
      } catch (error) {
        lastError = { statusCode: 0, data: { error: { code: 'NETWORK_ERROR', message: error.message } }, headers: {} }
        var delay = getRetryDelay(attempt)
        console.warn('[mimoTtsRequest] 请求异常 requestId:', requestId, error.message, delay + 'ms 后重试')
        if (attempt < MIMO_MAX_RETRIES - 1) {
          await new Promise(function(resolve) { setTimeout(resolve, delay) })
        }
      }
    }

    console.error('[mimoTtsRequest] 重试耗尽, requestId:', requestId)
    return lastError || {
      statusCode: 500,
      data: { error: { code: 'RETRY_EXHAUSTED', message: 'MiMo TTS 重试耗尽' } },
      headers: {},
      _requestId: requestId
    }
  }

  function parseMimoTtsResponse(response) {
    if (!response) {
      return { success: false, audioBase64: null, errorMessage: 'MiMo TTS 响应为空', errorCode: 'MIMO_EMPTY_RESPONSE', requestId: '' }
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      var mapped = mapMimoError(response.statusCode, response.data)
      return {
        success: false,
        audioBase64: null,
        errorMessage: mapped.message,
        errorCode: mapped.code,
        errorCategory: mapped.category,
        statusCode: response.statusCode,
        requestId: response._requestId || ''
      }
    }

    var body = response.data || {}
    if (body.error) {
      var errCode = (typeof body.error === 'object' && body.error.code) ? body.error.code : 'MIMO_API_ERROR'
      var errMessage = extractApiErrorMessage(body)
      return {
        success: false,
        audioBase64: null,
        errorMessage: errMessage || 'MiMo TTS 返回错误',
        errorCode: errCode,
        errorCategory: 'SERVICE_ERROR',
        statusCode: response.statusCode,
        requestId: response._requestId || ''
      }
    }

    var choices = body.choices || []
    if (choices.length > 0 && choices[0].message && choices[0].message.audio && choices[0].message.audio.data) {
      return {
        success: true,
        audioBase64: choices[0].message.audio.data,
        errorMessage: '',
        requestId: response._requestId || '',
        audioFormat: (choices[0].message.audio.format) || 'wav'
      }
    }

    return {
      success: false,
      audioBase64: null,
      errorMessage: 'MiMo TTS 未返回音频数据',
      errorCode: 'MIMO_NO_AUDIO',
      errorCategory: 'SERVICE_ERROR',
      statusCode: response.statusCode,
      requestId: response._requestId || ''
    }
  }

  async function uploadAudioToCloud(audioBuffer, cloudPath) {
    const uploadResult = await withTimeout(
      cloud.uploadFile({ cloudPath, fileContent: audioBuffer }),
      CLOUD_OPERATION_TIMEOUT_MS,
      '上传 TTS 音频到云存储超时'
    )

    const tempUrlResult = await withTimeout(
      cloud.getTempFileURL({ fileList: [uploadResult.fileID] }),
      CLOUD_OPERATION_TIMEOUT_MS,
      '获取 TTS 云存储链接超时'
    )

    const file = tempUrlResult.fileList && tempUrlResult.fileList[0]
    if (file && file.status === 0 && file.tempFileURL) {
      return { fileID: uploadResult.fileID, cloudPath, tempFileURL: file.tempFileURL }
    }
    return null
  }

  async function handleTextToAudio(data) {
    var requestId = generateRequestId('tts')
    var startTime = Date.now()

    var isVoiceClone = !!(data && data.cloneAudioFileID)
    var effectiveModel = isVoiceClone ? MIMO_TTS_MODELS.VOICE_CLONE : ((data && data.model) || MIMO_TTS_MODELS.STANDARD)
    var mimoVoice = isVoiceClone ? null : ((data && data.timbre) || MIMO_VOICES.BINGTANG)
    var mimoFormat = (data && data.stream) ? MIMO_AUDIO_FORMATS.PCM16 : MIMO_AUDIO_FORMATS.WAV

    logTtsRequest(requestId, {
      model: effectiveModel,
      voice: mimoVoice,
      isVoiceClone: isVoiceClone,
      text: (data && data.text) || '',
      saveToCloud: !!(data && data.saveToCloud),
      userId: (data && data.userId) || 'guest',
      status: 'received'
    })

    var validation = validateTtsRequest(data || {})
    if (!validation.valid) {
      var firstError = validation.errors[0]
      logTtsRequest(requestId, {
        model: effectiveModel,
        voice: mimoVoice,
        status: 'validation_failed',
        text: (data && data.text) || ''
      }, { errorCode: firstError.code, errorMessage: firstError.message })
      return createStandardErrorResponse(400, validation.errors.map(function(e) { return e.message }).join('; '), 'VALIDATION_ERROR', 'VALIDATION_ERROR')
    }

    var vp = validation.validatedParams
    console.log('[' + tag + '] MiMo TTS 开始合成, requestId:', requestId, '模型:', vp.model, ', 克隆:', isVoiceClone, ', 音色:', mimoVoice, ', 文本长度:', vp.text.length)

    if (vp.text.length > 0 && vp.saveToCloud && vp.cacheKey) {
      try {
        var cachedResult = await withTimeout(
          db.collection('tts_cache').where({ cacheKey: vp.cacheKey }).limit(1).get(),
          CLOUD_OPERATION_TIMEOUT_MS,
          '查询 TTS 缓存超时'
        )
        if (cachedResult.data && cachedResult.data.length > 0) {
          var cached = cachedResult.data[0]
          console.log('[' + tag + '] TTS 缓存命中, requestId:', requestId)
          logTtsRequest(requestId, { model: vp.model, voice: mimoVoice, status: 'cache_hit' }, { fromCache: true })
          return {
            success: true, statusCode: 200,
            data: { status: 'success', result: { audio_file_temp_url: cached.cloudFileURL, audio_file_cloud_path: cached.cloudFilePath, from_cache: true } },
            headers: {}, error: ''
          }
        }
      } catch (cacheErr) {
        console.warn('[' + tag + '] 查询 TTS 缓存失败，继续调用 API:', cacheErr.message)
      }
    }

    var slot = null
    try {
      slot = await acquireMimoRequestSlot()
    } catch (queueErr) {
      logTtsRequest(requestId, { model: vp.model, voice: mimoVoice, status: 'queue_timeout' })
      return createStandardErrorResponse(429, '服务繁忙，请求排队超时，请稍后重试', 'QUEUE_TIMEOUT', 'RATE_LIMIT')
    }

    try {
      var textChunks = splitTextForTts(vp.text, MIMO_TEXT_CHUNK_SIZE)
      console.log('[' + tag + '] 文本分段:', textChunks.length, '段, requestId:', requestId)
      logTtsRequest(requestId, { model: vp.model, voice: mimoVoice, text: vp.text, saveToCloud: vp.saveToCloud, status: 'processing' }, { chunkCount: textChunks.length })

      var cloneAudioBase64 = null
      if (isVoiceClone && vp.cloneAudioFileID) {
        try {
          console.log('[' + tag + '] 下载克隆音频样本:', vp.cloneAudioFileID, ', requestId:', requestId)
          var fileRes = await cloud.downloadFile({ fileID: vp.cloneAudioFileID })
          cloneAudioBase64 = fileRes.fileContent.toString('base64')
          if (cloneAudioBase64.length > 20 * 1024 * 1024) {
            return createStandardErrorResponse(400, '克隆音频样本过大，请使用不超过 15MB 的音频文件', 'CLONE_AUDIO_TOO_LARGE', 'CLONE_AUDIO_ERROR')
          }
          console.log('[' + tag + '] 克隆音频样本下载完成，base64 长度:', cloneAudioBase64.length)
        } catch (dlErr) {
          console.error('[' + tag + '] 下载克隆音频失败:', dlErr.message)
          return createStandardErrorResponse(500, '下载克隆音频样本失败: ' + dlErr.message, 'CLONE_AUDIO_DOWNLOAD_FAILED', 'CLONE_AUDIO_ERROR')
        }
      }

      var allAudioBuffers = []

      for (var i = 0; i < textChunks.length; i++) {
        var chunk = textChunks[i]
        console.log('[' + tag + '] 合成第 ' + (i + 1) + '/' + textChunks.length + ' 段，长度:', chunk.length)

        var requestData
        if (isVoiceClone) {
          // VoiceClone 文档：audio.voice 传参考音频 Data URI；messages 的 user 是风格指令，assistant 是要朗读的文本
          requestData = {
            model: vp.model,
            messages: [
              { role: 'user', content: vp.voiceStyle },
              { role: 'assistant', content: chunk }
            ],
            audio: { format: vp.format, voice: buildMimoAudioDataUri(cloneAudioBase64, vp.cloneAudioFileID) }
          }
        } else if (vp.model === MIMO_TTS_MODELS.VOICE_DESIGN) {
          // VoiceDesign 文档：messages 的 user 是音色描述，assistant 是要朗读的文本
          requestData = {
            model: vp.model,
            messages: [
              { role: 'user', content: vp.voiceStyle },
              { role: 'assistant', content: chunk }
            ],
            audio: { format: vp.format, optimize_text_preview: true }
          }
        } else {
          requestData = {
            model: vp.model,
            messages: [
              { role: 'user', content: vp.voiceStyle },
              { role: 'assistant', content: chunk }
            ],
            audio: { format: vp.format, voice: mimoVoice }
          }
        }

        if (vp.stream && textChunks.length === 1) {
          requestData.stream = true
        }

        var ttsStartTime = Date.now()
        var response = await mimoTtsRequest(requestData)
        var parsed = parseMimoTtsResponse(response)
        var ttsElapsed = Date.now() - ttsStartTime

        if (!parsed.success) {
          console.error('[' + tag + '] MiMo TTS 合成失败 (段 ' + (i + 1) + '), requestId:', requestId, ', error:', parsed.errorMessage)
          logTtsRequest(requestId, { model: vp.model, voice: mimoVoice, status: 'failed' }, {
            errorCode: parsed.errorCode,
            errorMessage: parsed.errorMessage,
            errorCategory: parsed.errorCategory,
            chunkIndex: i,
            elapsed: ttsElapsed
          })
          return {
            success: false,
            statusCode: parsed.statusCode || response.statusCode || 500,
            error: parsed.errorMessage,
            errorCode: parsed.errorCode || 'MIMO_TTS_FAILED',
            errorCategory: parsed.errorCategory || 'SERVICE_ERROR',
            data: { error_message: parsed.errorMessage, error_code: parsed.errorCode, requestId: parsed.requestId || requestId },
            headers: response.headers || {}
          }
        }

        var chunkBuffer = Buffer.from(parsed.audioBase64, 'base64')
        allAudioBuffers.push(chunkBuffer)
        console.log('[' + tag + '] 第 ' + (i + 1) + ' 段合成完成，大小:', chunkBuffer.length, 'bytes, 耗时:', ttsElapsed + 'ms')
      }

      var mergedBuffer = allAudioBuffers.length === 1 ? allAudioBuffers[0] : Buffer.concat(allAudioBuffers)
      console.log('[' + tag + '] 音频合并完成，总大小:', mergedBuffer.length, 'bytes, requestId:', requestId)

      var cloudFileURL = null
      var cloudFilePath = null
      var audioTempUrl = null

      if (vp.saveToCloud && vp.cacheKey) {
        cloudFilePath = 'tts-audio/' + vp.userId + '/' + vp.cacheKey + '.wav'
        try {
          var uploadResult = await uploadAudioToCloud(mergedBuffer, cloudFilePath)
          if (uploadResult) {
            cloudFileURL = uploadResult.tempFileURL
            audioTempUrl = cloudFileURL
            await ensureCollectionExists('tts_cache')
            await db.collection('tts_cache').add({
              data: {
                cacheKey: vp.cacheKey,
                text: vp.text.substring(0, 200),
                textLength: vp.text.length,
                cloudFilePath: cloudFilePath,
                cloudFileURL: cloudFileURL,
                fileSize: mergedBuffer.length,
                model: vp.model,
                voice: mimoVoice,
                isVoiceClone: isVoiceClone,
                createdAt: new Date()
              }
            })
            console.log('[' + tag + '] TTS 音频已缓存到云存储')
          }
        } catch (cloudErr) {
          console.error('[' + tag + '] 上传 TTS 音频到云存储失败:', cloudErr.message)
        }
      }

      if (!audioTempUrl) {
        var tempFileName = 'mimo-tts-temp/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.wav'
        try {
          var tempUpload = await uploadAudioToCloud(mergedBuffer, tempFileName)
          if (tempUpload) {
            audioTempUrl = tempUpload.tempFileURL
          }
        } catch (tempErr) {
          console.error('[' + tag + '] 上传临时 TTS 音频失败:', tempErr.message)
        }
      }

      var totalElapsed = Date.now() - startTime
      logTtsRequest(requestId, { model: vp.model, voice: mimoVoice, status: 'completed', text: vp.text, saveToCloud: vp.saveToCloud }, {
        totalElapsed: totalElapsed,
        chunkCount: textChunks.length,
        totalSize: mergedBuffer.length,
        format: vp.format
      })

      return {
        success: true, statusCode: 200,
        data: {
          status: 'success',
          result: {
            audio_file_temp_url: audioTempUrl || '',
            audio_file_cloud_path: cloudFilePath,
            audio_file_cloud_url: cloudFileURL,
            from_cache: false,
            model: vp.model,
            voice: mimoVoice,
            format: vp.format,
            text_length: vp.text.length,
            chunk_count: textChunks.length,
            is_voice_clone: isVoiceClone,
            request_id: requestId,
            total_elapsed_ms: totalElapsed,
            total_size: mergedBuffer.length
          }
        },
        headers: {}, error: ''
      }
    } catch (error) {
      var errorMessage = error && error.message ? error.message : 'MiMo 语音合成请求异常'
      console.error('[' + tag + '] MiMo 语音合成异常, requestId:', requestId, errorMessage)
      logTtsRequest(requestId, { model: effectiveModel, voice: mimoVoice, status: 'exception' }, { errorMessage: errorMessage })
      return createStandardErrorResponse(500, errorMessage, 'MIMO_TTS_EXCEPTION', 'NETWORK_ERROR')
    } finally {
      if (slot && typeof slot.release === 'function') {
        slot.release()
      }
    }
  }

  async function handleUploadAudioToCloud(data) {
    const { tempFilePath, userId } = data
    
    console.log(`[${tag}] 开始上传音频到云存储`)
    
    if (!tempFilePath) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少临时文件路径',
        data: {
          error_message: '缺少临时文件路径参数 tempFilePath'
        }
      }
    }
    
    try {
      const fs = require('fs')
      const path = require('path')
      
      const buffer = fs.readFileSync(tempFilePath)
      const cloudPath = `audio-voice/${userId || 'guest'}/${Date.now()}.mp3`
      
      console.log(`[${tag}] 上传音频到云存储，路径:`, cloudPath, ', 大小:', buffer.length, 'bytes')
      
      const uploadResult = await withTimeout(
        cloud.uploadFile({
          cloudPath,
          fileContent: buffer
        }),
        CLOUD_OPERATION_TIMEOUT_MS,
        '上传音频到微信云存储超时'
      )
      
      const tempUrlResult = await withTimeout(
        cloud.getTempFileURL({
          fileList: [uploadResult.fileID]
        }),
        CLOUD_OPERATION_TIMEOUT_MS,
        '获取云存储临时链接超时'
      )
      
      const file = tempUrlResult.fileList && tempUrlResult.fileList[0]
      if (!file || file.status !== 0 || !file.tempFileURL) {
        throw new Error('获取云存储临时链接失败')
      }
      
      console.log(`[${tag}] 音频上传成功，临时链接:`, file.tempFileURL)
      
      return {
        success: true,
        statusCode: 200,
        data: {
          fileID: uploadResult.fileID,
          cloudPath: cloudPath,
          tempFileURL: file.tempFileURL,
          fileSize: buffer.length
        }
      }
    } catch (error) {
      const errorMessage = error && error.message ? error.message : '上传音频失败'
      console.error(`[${tag}] 上传音频失败:`, errorMessage)
      
      return {
        success: false,
        statusCode: 500,
        error: errorMessage,
        data: {
          error_message: errorMessage
        }
      }
    }
  }

  /* ============================ Agnes 文本 / 提示词优化 ============================ */

  /**
   * action: chatCompletions —— 文本模型统一走 agnes-3.0-flash（OpenAI 兼容 Chat Completions）
   */
  async function handleAgnesChatCompletions(data) {
    const messages = (data && data.messages) || []

    if (!Array.isArray(messages) || messages.length === 0) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少消息内容',
        data: { error_message: '缺少消息内容' },
        headers: {}
      }
    }

    console.log(`[${tag}] Agnes 文本对话:`, {
      model: agnesConfig.AGNES_MODELS.TEXT,
      messageCount: messages.length
    })

    const temperature = data && typeof data.temperature === 'number' ? data.temperature : 0.7
    const result = await agnesClient.chatCompletion({
      messages,
      temperature,
      maxTokens: data && (data.max_tokens || data.maxTokens),
      topP: data && data.top_p
    })

    if (!result.content) {
      return {
        success: false,
        statusCode: result.statusCode || 500,
        error: result.error || 'Agnes 文本模型请求失败',
        data: result.raw || { error_message: result.error },
        headers: {}
      }
    }

    return {
      success: true,
      statusCode: 200,
      data: result.raw,
      headers: {},
      error: ''
    }
  }

  /**
   * action: optimizeImagePrompt —— 用 agnes-3.0-flash 把用户输入改写成更符合图片模型偏好的提示词
   * 参考文档推荐结构：「主体 + 场景/环境 + 风格 + 光照 + 构图 + 质量要求」
   */
  async function handleOptimizeImagePrompt(data) {
    const prompt = data && (data.prompt || data.userPrompt)

    if (!prompt || String(prompt).trim().length === 0) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少需要优化的提示词',
        data: { error_message: '缺少需要优化的提示词' },
        headers: {}
      }
    }

    const result = await agnesClient.optimizeImagePrompt({
      prompt,
      mode: data && data.mode,
      style: data && data.style,
      context: data && data.context
    })

    console.log(`[${tag}] 提示词优化${result.success ? '成功' : '失败（回退原提示词）'}:`, result.success ? result.prompt : result.error)

    return {
      success: true,
      statusCode: 200,
      data: {
        prompt: result.prompt || prompt,
        original: String(prompt),
        optimized: !!result.success
      },
      headers: {},
      error: ''
    }
  }

  /* ============================ Agnes 视频任务 ============================ */

  const VIDEO_JOB_COLLECTION = 'ai_video_jobs'

  function buildVideoJobId() {
    return 'vid_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)
  }

  async function resolvePublicMediaUrl(value) {
    if (!value) {
      return ''
    }
    if (String(value).indexOf('cloud://') === 0) {
      return await getCloudTempFileUrl(value)
    }
    return String(value)
  }

  /**
   * action: createVideoTask —— 创建 agnes-video-2.5-flash 视频任务
   * 参数：{ prompt, seconds(4-12), mode: 'text'|'reference'|'keyframe', images[], firstFrame, lastFrame, aspectRatio, seed, metadata }
   */
  async function handleCreateVideoTask(data) {
    const metadata = (data && data.metadata) || {}
    const prompt = data && data.prompt
    const mode = (data && data.mode) || 'text'
    const aspectRatio = (data && (data.aspectRatio || data.aspect_ratio)) || agnesConfig.AGNES_VIDEO.DEFAULT_ASPECT_RATIO
    const seconds = data && (data.seconds !== undefined ? data.seconds : data.duration)

    if (!prompt || String(prompt).trim().length === 0) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少视频提示词 prompt',
        data: { error_message: '缺少视频提示词 prompt' },
        headers: {}
      }
    }

    let images = [],
      firstFrame = '',
      lastFrame = ''

    try {
      const rawImages = Array.isArray(data && data.images) ? data.images.filter(Boolean) : []
      images = await Promise.all(rawImages.map((item) => resolvePublicMediaUrl(item)))
      firstFrame = await resolvePublicMediaUrl(data && (data.firstFrame || data.first_frame))
      lastFrame = await resolvePublicMediaUrl(data && (data.lastFrame || data.last_frame))
    } catch (urlError) {
      const urlErrorMessage = urlError && urlError.message ? urlError.message : '解析参考图片链接失败'
      console.error(`[${tag}] 创建视频任务时解析媒体链接失败:`, urlErrorMessage)
      return {
        success: false,
        statusCode: 500,
        error: '解析参考图片链接失败: ' + urlErrorMessage,
        data: { error_message: urlErrorMessage },
        headers: {}
      }
    }

    console.log(`[${tag}] 创建 Agnes 视频任务:`, {
      model: agnesConfig.AGNES_MODELS.VIDEO,
      mode,
      seconds,
      aspectRatio,
      imageCount: images.length
    })

    const result = await agnesClient.createVideoTask({
      prompt,
      seconds,
      mode,
      images,
      firstFrame,
      lastFrame,
      aspectRatio,
      seed: data && data.seed
    })

    if (!result.success) {
      return {
        success: false,
        statusCode: result.statusCode || 500,
        error: result.error || 'Agnes 视频任务创建失败',
        data: result.data || { error_message: result.error },
        headers: {}
      }
    }

    try {
      await ensureCollectionExists(VIDEO_JOB_COLLECTION)
      await db.collection(VIDEO_JOB_COLLECTION).add({
        data: {
          id: buildVideoJobId(),
          video_id: result.data.video_id,
          user_id: metadata.userId || metadata.user_id || null,
          prompt: String(prompt).substring(0, 2000),
          seconds: result.data.seconds,
          mode: result.data.mode,
          aspect_ratio: aspectRatio,
          image_count: images.length,
          status: result.data.status || 'queued',
          progress: 0,
          url: '',
          last_checked_at: 0,
          metadata: metadata,
          created_at: db.serverDate(),
          updated_at: db.serverDate()
        }
      })
    } catch (recordError) {
      console.warn(`[${tag}] 记录视频任务失败（不影响任务创建）:`, recordError && recordError.message ? recordError.message : recordError)
    }

    return {
      success: true,
      statusCode: 200,
      data: result.data,
      headers: {},
      error: ''
    }
  }

  /**
   * action: queryVideoTask —— 查询 agnes-video-2.5-flash 视频任务状态
   * 同一任务 5 秒内只向 Agnes 查询一次（Agnes 查询过频会 429），其余请求直接返回缓存状态
   */
  async function handleQueryVideoTask(data) {
    const videoId = data && (data.videoId || data.video_id || data.taskId)

    if (!videoId) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少 videoId',
        data: { error_message: '缺少 videoId' },
        headers: {}
      }
    }

    let record = null

    try {
      await ensureCollectionExists(VIDEO_JOB_COLLECTION)
      const recordRes = await db
        .collection(VIDEO_JOB_COLLECTION)
        .where({ video_id: videoId })
        .limit(1)
        .get()
      record = recordRes.data && recordRes.data[0] ? recordRes.data[0] : null
    } catch (recordError) {
      console.warn(`[${tag}] 查询视频任务记录失败:`, recordError && recordError.message ? recordError.message : recordError)
    }

    if (record && record.status === 'completed' && record.url) {
      return {
        success: true,
        statusCode: 200,
        data: {
          video_id: videoId,
          status: 'completed',
          progress: 100,
          url: record.url,
          seconds: record.seconds,
          cached: true
        },
        headers: {},
        error: ''
      }
    }

    if (record && record.status === 'failed') {
      return {
        success: false,
        statusCode: 500,
        error: record.error_message || '视频任务生成失败',
        data: {
          video_id: videoId,
          status: 'failed',
          error_message: record.error_message || '视频任务生成失败'
        },
        headers: {}
      }
    }

    const now = Date.now()
    const lastChecked = toTimestamp(record && record.last_checked_at)
    if (record && lastChecked > 0 && now - lastChecked < agnesConfig.AGNES_VIDEO.QUERY_MIN_INTERVAL_MS) {
      return {
        success: true,
        statusCode: 200,
        data: {
          video_id: videoId,
          status: record.status || 'pending',
          progress: record.progress || 0,
          url: record.url || '',
          cached: true
        },
        headers: {},
        error: ''
      }
    }

    const result = await agnesClient.queryVideoTask(videoId)

    if (result.rateLimited) {
      return {
        success: true,
        statusCode: 200,
        data: {
          video_id: videoId,
          status: (record && record.status) || 'pending',
          progress: (record && record.progress) || 0,
          url: (record && record.url) || '',
          rateLimited: true,
          cached: true
        },
        headers: {},
        error: ''
      }
    }

    if (!result.success) {
      return {
        success: false,
        statusCode: result.statusCode || 500,
        error: result.error || 'Agnes 视频任务查询失败',
        data: result.data || { error_message: result.error },
        headers: {}
      }
    }

    const status = result.data.status || 'pending'
    const progress = result.data.progress || 0
    const url = result.data.url || ''

    try {
      if (record) {
        await db
          .collection(VIDEO_JOB_COLLECTION)
          .doc(record._id)
          .update({
            data: {
              status: status,
              progress: progress,
              url: url,
              error_message: status === 'failed' ? (result.data.error && (result.data.error.message || result.data.error)) || '视频生成失败' : '',
              last_checked_at: Date.now(),
              updated_at: db.serverDate()
            }
          })
      }
    } catch (updateError) {
      console.warn(`[${tag}] 更新视频任务状态失败:`, updateError && updateError.message ? updateError.message : updateError)
    }

    return {
      success: true,
      statusCode: 200,
      data: {
        video_id: videoId,
        status: status,
        progress: progress,
        url: url,
        seconds: result.data.seconds || (record && record.seconds) || '',
        size: result.data.size || agnesConfig.AGNES_VIDEO.SIZE
      },
      headers: {},
      error: ''
    }
  }

  function handleProxyAction(action, data) {
    if (action === 'getAsyncImageJob') {
      return handleGetAsyncImageJob(data)
    }

    if (action === 'processAsyncImageJob') {
      return handleProcessAsyncImageJob(data)
    }

    if (action === 'saveImageAssetRecord') {
      return handleSaveImageAssetRecord(data)
    }

    if (action === 'visionTransformFromCloud') {
      return handleVisionTransformFromCloud(data)
    }

    if (action === 'textToImageGenerateToCloud') {
      return handleTextToImageGenerateToCloud(data)
    }

    if (action === 'chatCompletions') {
      return handleAgnesChatCompletions(data)
    }

    if (action === 'optimizeImagePrompt') {
      return handleOptimizeImagePrompt(data)
    }

    if (action === 'createVideoTask') {
      return handleCreateVideoTask(data)
    }

    if (action === 'queryVideoTask') {
      return handleQueryVideoTask(data)
    }

    if (action === 'streamChat') {
      return handleStreamChat(data)
    }

    if (action === 'getConversations') {
      return handleGetConversations(data)
    }

    if (action === 'getConversationMessages') {
      return handleGetConversationMessages(data)
    }

    if (action === 'createConversation') {
      return handleCreateConversation(data)
    }

    if (action === 'updateConversation') {
      return handleUpdateConversation(data)
    }

    if (action === 'deleteConversation') {
      return handleDeleteConversation(data)
    }

    if (action === 'saveMessages') {
      return handleSaveMessages(data)
    }

    if (action === 'deleteMessages') {
      return handleDeleteMessages(data)
    }

    if (action === 'searchConversations') {
      return handleSearchConversations(data)
    }

    if (action === 'audioToText') {
      return handleAudioToText(data)
    }

    if (action === 'recognizeVoiceWithFileID') {
      return handleRecognizeVoiceWithFileID(data)
    }

    if (action === 'textToAudio') {
      return handleTextToAudio(data)
    }

    if (action === 'submitTtsJob') {
      return handleSubmitTtsJob(data)
    }

    if (action === 'getTtsJobResult') {
      return handleGetTtsJobResult(data)
    }

    if (action === 'uploadAudioToCloud') {
      return handleUploadAudioToCloud(data)
    }

    return (async () => {
      if (!action || !ACTION_CONFIG[action]) {
        const error = `不支持的代理动作: ${action || 'empty'}`
        return {
          success: false,
          statusCode: 400,
          error,
          data: {
            error_message: error
          },
          headers: {}
        }
      }

      if (!API_KEY) {
        const error = 'AI API 密钥缺失'
        return {
          success: false,
          statusCode: 500,
          error,
          data: {
            error_message: error
          },
          headers: {}
        }
      }

      try {
        const config = ACTION_CONFIG[action]
        const response = await requestJson(
          config.url,
          data,
          {
            Authorization: `Bearer ${API_KEY}`
          },
          tag
        )

        const success = response.statusCode >= 200 && response.statusCode < 300
        const errorMessage = success ? '' : extractErrorMessage(response.data, 'AI 代理请求失败')

        console.log(`[${tag}] 请求完成:`, {
          action,
          statusCode: response.statusCode,
          success
        })

        return {
          success,
          statusCode: response.statusCode,
          data: response.data,
          headers: response.headers,
          error: errorMessage
        }
      } catch (error) {
        const errorMessage = error && error.message ? error.message : 'AI 代理请求异常'
        console.error(`[${tag}] 请求失败:`, action, errorMessage)

        return {
          success: false,
          statusCode: 500,
          error: errorMessage,
          data: {
            error_message: errorMessage
          },
          headers: {}
        }
      }
    })()
  }

  return {
    isAsyncImageAction,
    handleVisionTransformFromCloud,
    handleTextToImageGenerateToCloud,
    handleAgnesChatCompletions,
    handleOptimizeImagePrompt,
    handleCreateVideoTask,
    handleQueryVideoTask,
    handleSaveImageAssetRecord,
    handleGetAsyncImageJob,
    handleProcessAsyncImageJob,
    handleProxyAction,
    submitAsyncImageJob,
    handleEvent,
    handleStreamChat,
    handleGetConversations,
    handleGetConversationMessages,
    handleCreateConversation,
    handleUpdateConversation,
    handleDeleteConversation,
    handleSaveMessages,
    handleDeleteMessages,
    handleSearchConversations
  }
}

module.exports = {
  createAiProxyHandlers
}
