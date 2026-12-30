const cloud = require('wx-server-sdk')
const https = require('https')
const {URL} = require('url')
const agnesConfig = require('./agnes-config')
const agnesClient = require('./agnes-client')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()

console.log('[ai-proxy] Agnes 密钥:', agnesClient.maskKey(agnesConfig.getAgnesApiKey()))
const API_KEY = process.env.DOUBAO_API_KEY || process.env.WCODE_API_KEY || process.env.TARO_APP_DOUBAO_API_KEY || ''
const REQUIRED_VISION_SOURCE_BYTES = Math.floor(4.5 * 1024 * 1024)
const MIN_VISION_SOURCE_BYTES = 80 * 1024
const CLOUD_OPERATION_TIMEOUT_MS = 45000
const IMAGE_REQUEST_TIMEOUT_MS = 540000
const ASYNC_IMAGE_JOB_COLLECTION = 'ai_image_jobs'
const ASYNC_IMAGE_JOB_STATUS_CODE = 202
const ASYNC_IMAGE_JOB_STALE_PROCESSING_MS = 120000

// 文本（agnes-3.0-flash）与图片（agnes-image-2.5-flash）统一走 Agnes AI 官方接口
const ACTION_CONFIG = {
  chatCompletions: {
    url: agnesConfig.AGNES_ENDPOINTS.chat
  },
  visionTransform: {
    url: agnesConfig.AGNES_ENDPOINTS.image
  },
  textToImageGenerate: {
    url: agnesConfig.AGNES_ENDPOINTS.image
  }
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

    if (!sourceFileId && !sourceUrl) {
      return {
        success: false,
        statusCode: 400,
        error: '缺少 sourceFileId',
        data: {
          error_message: '缺少 sourceFileId'
        },
        headers: {}
      }
    }

    let agnesImages = []
    let preparedSource = null

    try {
      if (sourceUrl) {
        if (String(sourceUrl).indexOf('cloud://') === 0) {
          preparedSource = await prepareVisionSourceImage(sourceUrl)
          agnesImages.push(await resolveAgnesImageInput(sourceUrl))
        } else {
          agnesImages.push(String(sourceUrl))
        }
      } else {
        preparedSource = await prepareVisionSourceImage(sourceFileId)
        agnesImages.push(await resolveAgnesImageInput(sourceFileId))
      }
    } catch (inputError) {
      const inputErrorMessage = inputError && inputError.message ? inputError.message : '读取参考图片失败'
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

    // 图生图 = Agnes 图片接口 + extra_body.image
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
          ? '源图片超过 AI 上限，请重新上传不超过 4.5 MB 的照片。'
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
          source_file_id: preparedSource.sourceFileId,
          original_source_file_id: sourceFileId,
          source_asset_normalized: preparedSource.normalized,
          source_asset_record: preparedSource.assetRecord,
          image_urls: storedImageIds,
          stored_assets: storedAssets
        }
      },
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
        headers: jobRecord.result_headers || {},
        error: ''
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

  return {
    isAsyncImageAction,
    handleVisionTransformFromCloud,
    handleTextToImageGenerateToCloud,
    handleSaveImageAssetRecord,
    handleGetAsyncImageJob,
    handleProcessAsyncImageJob,
    handleProxyAction,
    submitAsyncImageJob,
    handleEvent
  }
}

module.exports = {
  createAiProxyHandlers
}
