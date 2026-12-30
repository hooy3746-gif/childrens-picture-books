/**
 * AI 服务调用封装（通过云函数 wcode-proxy 转发，避免微信小程序域名白名单问题）
 *
 * 文本模型：agnes-3.0-flash        （提示词优化 / 故事生成 / AI 聊天）
 * 图片模型：agnes-image-2.5-flash  （文生图 / 图生图 / 多图合成）
 * 视频模型：agnes-video-2.5-flash  （绘本动画视频，按镜头分段生成后拼接播放）
 */

const WCODE_CONFIG = {
  LLM_MODEL: 'agnes-3.0-flash',
  IMAGE_MODEL: 'agnes-image-2.5-flash',
  VIDEO_MODEL: 'agnes-video-2.5-flash',
  CLOUD_FUNCTION_NAME: 'wcode-proxy',
  // 图片尺寸档位与宽高比（Agnes Image 2.5 Flash 文档）
  IMAGE_SIZES: ['1K', '2K', '3K', '4K'],
  IMAGE_RATIOS: ['1:1', '3:4', '4:3', '16:9', '9:16', '2:3', '3:2', '21:9'],
  // 视频单段时长限制（Agnes Video 2.5 Flash：seconds 4-12，size 固定 720P）
  VIDEO_SECONDS_MIN: 4,
  VIDEO_SECONDS_MAX: 12,
  VIDEO_MAX_TOTAL_SECONDS: 60,
  VIDEO_ASPECT_RATIOS: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16']
}

function callCloudFunction(action, data, options) {
  var opts = options || {}
  var timeoutMs = opts.timeout || 60000

  console.log('[万码云API] 调用云函数:', {
    action: action,
    hasData: !!data,
    cloudFunctionName: WCODE_CONFIG.CLOUD_FUNCTION_NAME,
    timeout: timeoutMs
  })

  return new Promise(function(resolve, reject) {
    var timerId = setTimeout(function() {
      reject(new Error('云函数调用超时 (' + timeoutMs + 'ms)'))
    }, timeoutMs)

    wx.cloud.callFunction({
      name: WCODE_CONFIG.CLOUD_FUNCTION_NAME,
      data: {
        action: action,
        data: data
      },
      success: function(response) {
        clearTimeout(timerId)
        console.log('[万码云API] 云函数返回:', {
          action: action,
          result: response.result
        })

        var result = response.result || {}

        if (result.success) {
          resolve(result)
        } else {
          var errorMessage = result.error || '云函数调用失败'
          console.error('[万码云API] 云函数失败:', errorMessage)
          reject(new Error(errorMessage))
        }
      },
      fail: function(error) {
        clearTimeout(timerId)
        console.error('[万码云API] 云函数调用异常:', error)
        var errorMessage = (error && error.errMsg) || '云函数调用失败'
        reject(new Error(errorMessage))
      }
    })
  })
}

function callCloudFunctionWithRetry(action, data, retryCount) {
  const maxRetries = retryCount || 3

  return new Promise(function(resolve, reject) {
    let retryIndex = 0

    function tryCall() {
      console.log('[万码云API] 第', retryIndex + 1, '次尝试调用云函数:', action)

      callCloudFunction(action, data)
        .then(function(result) {
          console.log('[万码云API] 第', retryIndex + 1, '次尝试成功')
          resolve(result)
        })
        .catch(function(error) {
          console.error('[万码云API] 第', retryIndex + 1, '次尝试失败:', error)

          retryIndex++

          if (retryIndex >= maxRetries) {
            console.error('[万码云API] 重试', maxRetries, '次后仍然失败')
            reject(error)
          } else {
            console.log('[万码云API] 等待', 1000 * retryIndex, '毫秒后重试...')
            setTimeout(tryCall, 1000 * retryIndex)
          }
        })
    }

    tryCall()
  })
}

function pollAsyncJob(jobId, maxAttempts, interval) {
  maxAttempts = maxAttempts || 120
  interval = interval || 1000

  console.log('[万码云API] 开始轮询任务状态:', jobId)

  return new Promise(function(resolve, reject) {
    let attempts = 0

    function checkStatus() {
      attempts++

      getAsyncImageJob(jobId).then(function(result) {
        if (!result.success) {
          reject(new Error(result.error || '检查任务状态失败'))
          return
        }

        const data = result.data || {}

        if (data.status === 'success') {
          console.log('[万码云API] 任务完成!')
          resolve(result)
          return
        }

        if (data.status === 'failed') {
          console.error('[万码云API] 任务失败')
          const errorMsg = (data.data && data.data.error_message) || '任务失败'
          reject(new Error(errorMsg))
          return
        }

        console.log('[万码云API] 任务状态:', data.status, '进度:', attempts, '/', maxAttempts)

        if (attempts >= maxAttempts) {
          reject(new Error('任务超时，请稍后查看'))
          return
        }

        setTimeout(checkStatus, interval)
      }).catch(function(error) {
        console.error('[万码云API] 检查任务状态出错:', error)

        if (attempts >= maxAttempts) {
          reject(error)
          return
        }

        setTimeout(checkStatus, interval)
      })
    }

    checkStatus()
  })
}

function chatCompletions(messages, options) {
  options = options || {}
  const temperature = options.temperature || 0.7
  const maxTokens = options.maxTokens || 2000

  console.log('[万码云API] 聊天请求（通过云函数）:', {
    model: WCODE_CONFIG.LLM_MODEL,
    messageCount: messages.length
  })

  return callCloudFunction('chatCompletions', {
    model: WCODE_CONFIG.LLM_MODEL,
    messages: messages,
    temperature: temperature,
    max_tokens: maxTokens
  }).then(function(result) {
    console.log('[万码云API] 聊天返回:', {
      success: result.success
    })

    const data = result.data || {}
    const choices = data.choices || []
    if (choices.length > 0 && choices[0].message) {
      return {
        success: true,
        content: choices[0].message.content
      }
    } else {
      return {
        success: true,
        content: (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || ''
      }
    }
  })
}

function generateStory(params) {
  console.log('[万码云API] 生成故事（通过云函数）:', params)

  const systemPrompt = buildStoryPrompt(params)
  let userContent = '请为' + params.ageGroup + '的孩子创作一个关于"' + params.theme + '"的' + (params.storyType === 'featured' ? '精选' : '互动') + '故事。'

  if (params.gender && params.gender !== '不指定') {
    userContent += '\n故事的主角性别应该是' + params.gender + '，使用相应的代词(' + (params.gender === '男孩' ? '他' : '她') + ')。'
  }

  if (params.customTitle) {
    userContent += '\n故事题目必须是："' + params.customTitle + '"'
  }

  if (params.characterName) {
    userContent += '\n故事的主角名字必须是："' + params.characterName + '"'
  }

  return chatCompletions([
    {
      role: 'system',
      content: systemPrompt
    },
    {
      role: 'user',
      content: userContent
    }
  ], {
    temperature: 0.7,
    maxTokens: 1500
  }).then(function(response) {
    if (response.success && response.content) {
      const story = parseStoryContent(response.content, params.storyType)

      if (params.customTitle) {
        story.title = params.customTitle
      }

      return {
        success: true,
        story: story
      }
    } else {
      throw new Error(response.error || '生成故事失败')
    }
  }).catch(function(error) {
    console.error('[万码云API] 生成故事失败:', error)
    return {
      success: false,
      error: error.message || '生成故事失败'
    }
  })
}

function buildStoryPrompt(params) {
  const lengthMap = {
    short: '300-500字',
    medium: '500-800字',
    long: '800-1200字'
  }

  const length = lengthMap[params.length || 'medium']

  if (params.storyType === 'featured') {
    return '你是一位专业的儿童故事作家。请创作一个适合' + params.ageGroup + '儿童阅读的精选故事。\n\n要求：\n1. 故事主题：' + params.theme + '\n2. 故事长度：' + length + '\n3. 语言风格：简单易懂，富有童趣\n4. 内容要求：\n   - 情节完整，有开头、发展、高潮和结尾\n   - 包含积极正面的价值观\n   - 语言生动，富有想象力\n   - 适合' + params.ageGroup + '的认知水平\n\n请按以下格式输出：\n【标题】故事标题\n【正文】故事内容'
  } else {
    return '你是一位专业的儿童故事作家。请创作一个适合' + params.ageGroup + '儿童阅读的互动故事。\n\n要求：\n1. 故事主题：' + params.theme + '\n2. 故事长度：' + length + '\n3. 语言风格：简单易懂，富有童趣\n4. 内容要求：\n   - 情节完整，有开头、发展、高潮和结尾\n   - 包含积极正面的价值观\n   - 语言生动，富有想象力\n   - 适合' + params.ageGroup + '的认知水平\n   - 在故事中设置3-5个互动问题，引导孩子思考\n\n请按以下格式输出：\n【标题】故事标题\n【正文】故事内容\n【问题1】问题内容\n【答案1】期望答案\n【问题2】问题内容\n【答案2】期望答案\n...'
  }
}

function parseStoryContent(content, storyType) {
  const titleMatch = content.match(/【标题】(.+?)(?:\n|【)/s)
  const title = titleMatch ? titleMatch[1].trim() : '未命名故事'

  const contentMatch = content.match(/【正文】(.+?)(?:【问题|$)/s)
  const storyContent = contentMatch ? contentMatch[1].trim() : content

  let questions = undefined

  if (storyType === 'interactive') {
    questions = []
    const questionPattern = /【问题(\d+)】(.+?)【答案\1】(.+?)(?=【问题|$)/gs
    let match

    while ((match = questionPattern.exec(content)) !== null) {
      questions.push({
        question: match[2].trim(),
        expectedAnswer: match[3].trim()
      })
    }
  }

  return {
    title: title,
    content: storyContent,
    questions: questions
  }
}

function extractImageFromJobResult(jobResult) {
  const jobData = jobResult.data || {}
  const innerData = jobData.data || {}
  const imageUrls = innerData.provider_image_urls || innerData.image_urls || []
  const storedAssets = innerData.stored_assets || []

  console.log('[万码云API] 提取图片信息，第三方链接:', imageUrls)

  if (imageUrls.length > 0) {
    return {
      success: true,
      qVersionUrl: imageUrls[0],
      qVersionFileId: '',
      providerImageUrl: imageUrls[0],
      allImageUrls: imageUrls,
      storedAssets: storedAssets
    }
  } else {
    throw new Error('没有返回图片链接')
  }
}

function generateQVersion(params) {
  console.log('[AI服务] 生成Q版形象（Agnes 图生图）:', params)

  const childName = params.childName
  const childAge = params.childAge
  const rawPrompt = buildQVersionPrompt(childName, childAge)

  // 先用 agnes-3.0-flash 优化提示词（图生图结构：改变要求 + 新风格/场景 + 增减元素 + 需要保留的元素）
  return optimizeImagePrompt({
    prompt: rawPrompt,
    mode: 'img2img',
    context: '把孩子的真实照片转换成儿童绘本里的 Q 版卡通主角，必须保留人物主要特征（发型、脸型、笑容）'
  }).then(function(optResult) {
    const prompt = (optResult && optResult.prompt) ? optResult.prompt : rawPrompt
    console.log('[AI服务] Q版形象提示词:', prompt)

    const data = {
      sourceFileId: params.imageUrl,
      prompt: prompt,
      size: params.size || '1K',
      ratio: params.ratio || '1:1',
      metadata: {
        childName: childName,
        childAge: childAge,
        assetType: 'qversion',
        userId: params.userId || null
      }
    }

    return callCloudFunction('visionTransformFromCloud', data, { timeout: 360000 })
  }).then(function(result) {
    if (!result.success) {
      throw new Error(result.error || '生成失败')
    }

    console.log('[AI服务] 云函数返回结果:', result)
    return extractImageFromJobResult(result)
  }).catch(function(error) {
    console.error('[AI服务] Q版生成失败:', error)
    return {
      success: false,
      error: error.message || 'Q版生成失败，请检查网络后重试'
    }
  })
}

function buildQVersionPrompt(childName, childAge) {
  let prompt = '把照片中的人物变成可爱的Q版卡通形象，风格要简洁、圆润、可爱，色彩鲜艳，适合儿童绘本使用。'

  if (childName) {
    prompt += ' 这个孩子的名字叫' + childName + '。'
  }

  if (childAge) {
    prompt += ' 适合' + childAge + '儿童的审美。'
  }

  prompt += ' 保持人物的主要特征，但要Q萌可爱，头大身小，眼睛大而明亮，表情友好开心。背景可以简化或留白，突出人物形象。'

  return prompt
}

function saveImageAssetRecord(assetData) {
  console.log('[万码云API] 保存图片资产记录:', assetData)

  return callCloudFunction('saveImageAssetRecord', assetData)
}

function getAsyncImageJob(jobId) {
  return callCloudFunction('getAsyncImageJob', { jobId: jobId })
}

function processAsyncImageJob(jobId) {
  return callCloudFunction('processAsyncImageJob', { jobId: jobId })
}

function generatePictureBook(params) {
  console.log('[万码云API] 生成绘本（通过云函数）:', params)

  return new Promise(function(resolve, reject) {
    try {
      resolve({
        success: true,
        pictureBook: {
          title: params.theme || '儿童绘本',
          pages: []
        }
      })
    } catch (error) {
      reject(error)
    }
  })
}

function generateStoryPages(params) {
  console.log('[万码云API] 生成绘本故事:', params)

  const theme = params.theme || '冒险'
  const childName = params.childName || '小朋友'
  const childAge = params.childAge || '4-6岁'

  const prompt = '给' + childAge + '的孩子' + childName + '，写关于"' + theme + '"的5个故事片段。每个片段50字左右，配场景描述。返回JSON格式：{"title":"标题","pages":[{"text":"内容","scene":"场景"},...]}'

  const data = {
    model: WCODE_CONFIG.LLM_MODEL,
    messages: [
      {
        role: 'user',
        content: prompt
      }
    ],
    stream: false,
    max_tokens: 1000,
    temperature: 0.7
  }

  return callCloudFunction('chatCompletions', data).then(function(result) {
    if (!result.success) {
      throw new Error(result.error || '故事生成失败')
    }

    console.log('[万码云API] 故事生成结果:', result)

    var storyData

    try {
      var content = result.data.choices && result.data.choices[0] && result.data.choices[0].message && result.data.choices[0].message.content
      if (content) {
        storyData = JSON.parse(content)
      }
    } catch (e) {
      console.error('[万码云API] 解析故事失败:', e)
    }

    if (!storyData || !storyData.pages || storyData.pages.length < 5) {
      console.log('[万码云API] 使用备用故事生成')
      storyData = generateFallbackStoryPages(theme, childName, childAge)
    }

    return {
      success: true,
      title: storyData.title,
      pages: storyData.pages
    }
  }).catch(function(error) {
    console.error('[万码云API] 故事生成失败:', error)
    return {
      success: false,
      error: error.message || '故事生成失败，请重试',
      title: (childName || '小朋友') + '的' + theme + '故事',
      pages: generateFallbackStoryPages(theme, childName, childAge).pages
    }
  })
}

function generateFallbackStoryPages(theme, childName, childAge) {
  var name = childName || '小朋友'

  var storyPages = [
    {
      text: '很久很久以前，有一个叫' + name + '的小朋友，住在一个充满' + theme + '的地方。',
      scene: '一个温馨的家，' + name + '站在窗边，外面是美丽的花园'
    },
    {
      text: '有一天，' + name + '决定去探索一个关于' + theme + '的奇妙世界，一路上充满了惊喜。',
      scene: name + '背着小背包，站在一条通往森林的小路上'
    },
    {
      text: '在探索中，' + name + '遇到了一个神秘的朋友，他们一起分享了快乐的时光。',
      scene: name + '和一只可爱的小动物在草地上玩耍'
    },
    {
      text: '时间过得很快，太阳落山了，' + name + '和朋友们一起欣赏美丽的日落。',
      scene: name + '坐在山顶，看着金色的日落'
    },
    {
      text: '这真是美好的一天！' + name + '带着满满的快乐回到了家，期待下次的冒险。',
      scene: name + '躺在床上，脸上带着甜美的微笑，月光洒进房间'
    }
  ]

  return {
    title: name + '的' + theme + '故事',
    pages: storyPages
  }
}

function transformImageForStory(params) {
  console.log('[AI服务] 根据故事情节生成绘本配图（Agnes 图生图）:', params)

  var rawPrompt = params.prompt || '根据场景优化图片'
  var sourceOptions = {}
  if (params.sourceUrl) {
    sourceOptions.sourceUrl = params.sourceUrl
  } else if (params.sourceFileId) {
    sourceOptions.sourceFileId = params.sourceFileId
  }

  // 先用 agnes-3.0-flash 优化提示词（图生图结构：改变要求 + 新风格/场景 + 增减元素 + 需要保留的元素）
  return optimizeImagePrompt({
    prompt: rawPrompt,
    mode: 'img2img',
    context: params.context || '把参考图中的 Q 版主角放进新的故事情景里，保持角色形象一致、画风统一'
  }).then(function(optResult) {
    var prompt = (optResult && optResult.prompt) ? optResult.prompt : rawPrompt

    var data = Object.assign({
      prompt: prompt,
      size: params.size || '1K',
      ratio: params.ratio || '1:1',
      metadata: {
        assetType: 'story-page',
        pageIndex: params.pageIndex || 0
      }
    }, sourceOptions)

    return callCloudFunction('visionTransformFromCloud', data, { timeout: 360000 })
  }).then(function(result) {
    if (!result.success) {
      throw new Error(result.error || '图片优化失败')
    }

    console.log('[AI服务] 图片优化完成:', result)
    return extractImageFromJobResult(result)
  }).catch(function(error) {
    console.error('[AI服务] 图片优化失败:', error)
    return {
      success: false,
      error: error.message || '图片优化失败，请重试',
      qVersionUrl: params.fallbackImage || ''
    }
  })
}

/* ============================================================
 * Agnes 图片 / 视频 新接口
 * ============================================================ */

/**
 * 调用云函数并返回原始结果（不因 success=false 抛错）
 */
function callCloudFunctionRaw(action, data, options) {
  var opts = options || {}
  var timeoutMs = opts.timeout || 60000

  return new Promise(function(resolve, reject) {
    var timerId = setTimeout(function() {
      reject(new Error('云函数调用超时 (' + timeoutMs + 'ms)'))
    }, timeoutMs)

    wx.cloud.callFunction({
      name: WCODE_CONFIG.CLOUD_FUNCTION_NAME,
      data: {
        action: action,
        data: data
      },
      success: function(response) {
        clearTimeout(timerId)
        resolve((response && response.result) || {})
      },
      fail: function(error) {
        clearTimeout(timerId)
        reject(new Error((error && error.errMsg) || '云函数调用失败'))
      }
    })
  })
}

/**
 * 用 agnes-3.0-flash 优化用户输入的绘画提示词
 * 参考文档推荐结构：主体 + 场景/环境 + 风格 + 光照 + 构图 + 质量要求
 * 失败时自动回退原提示词（不阻断生成）
 */
function optimizeImagePrompt(params) {
  var p = params || {}
  var originalPrompt = p.prompt || ''

  if (!originalPrompt || String(originalPrompt).trim().length === 0) {
    return Promise.resolve({ success: false, prompt: '', original: '', optimized: false })
  }

  return callCloudFunctionRaw('optimizeImagePrompt', {
    prompt: originalPrompt,
    mode: p.mode || 'text2img',
    style: p.style || '',
    context: p.context || ''
  }, { timeout: 60000 }).then(function(result) {
    var data = (result && result.data) || {}
    if (result && result.success && data.prompt) {
      return {
        success: true,
        prompt: data.prompt,
        original: data.original || originalPrompt,
        optimized: !!data.optimized
      }
    }
    return { success: false, prompt: originalPrompt, original: originalPrompt, optimized: false }
  }).catch(function(error) {
    console.warn('[AI服务] 提示词优化失败，使用原提示词:', error.message)
    return { success: false, prompt: originalPrompt, original: originalPrompt, optimized: false }
  })
}

/**
 * 文生图 / 图生图 / 多图合成（Agnes Image 2.5 Flash）
 * @param {Object} params
 *   prompt     {string} 提示词
 *   ratio      {string} '1:1' | '3:4' | '4:3' | '16:9' | '9:16' | '2:3' | '3:2' | '21:9'
 *   size       {string} '1K' | '2K' | '3K' | '4K'
 *   imageUrls  {string[]} 可选：参考图片（公网 URL 或 cloud:// fileID）→ 有图片即图生图
 *   metadata   {Object} 可选：记录信息
 */
function generateImage(params) {
  var p = params || {}

  if (!p.prompt || String(p.prompt).trim().length === 0) {
    return Promise.resolve({ success: false, error: '请输入提示词' })
  }

  var data = {
    prompt: p.prompt,
    size: p.size || '1K',
    ratio: p.ratio || '1:1',
    metadata: p.metadata || {}
  }

  if (Array.isArray(p.imageUrls) && p.imageUrls.length > 0) {
    data.imageUrls = p.imageUrls
  }

  return callCloudFunction('textToImageGenerateToCloud', data, { timeout: 360000 })
    .then(function(result) {
      var info = extractImageFromJobResult(result)
      info.imageUrl = info.qVersionUrl
      info.prompt = p.prompt
      return info
    })
    .catch(function(error) {
      console.error('[AI服务] 图片生成失败:', error)
      return { success: false, error: error.message || '图片生成失败，请稍后重试' }
    })
}

/**
 * 创建视频任务（Agnes Video 2.5 Flash）
 * @param {Object} params { prompt, seconds(4-12), mode:'text'|'reference'|'keyframe', images[], aspectRatio, metadata }
 */
function createVideoTask(params) {
  var p = params || {}
  var data = {
    prompt: p.prompt,
    seconds: p.seconds,
    mode: p.mode || 'text',
    aspectRatio: p.aspectRatio || '16:9',
    metadata: p.metadata || {}
  }
  if (Array.isArray(p.images) && p.images.length > 0) {
    data.images = p.images
  }
  if (p.firstFrame) data.firstFrame = p.firstFrame
  if (p.lastFrame) data.lastFrame = p.lastFrame

  return callCloudFunctionRaw('createVideoTask', data, { timeout: 130000 }).then(function(result) {
    if (result && result.success && result.data) {
      return { success: true, data: result.data }
    }
    return { success: false, error: (result && result.error) || '视频任务创建失败' }
  }).catch(function(error) {
    return { success: false, error: error.message || '视频任务创建失败' }
  })
}

/**
 * 查询视频任务状态
 */
function queryVideoTask(videoId) {
  return callCloudFunctionRaw('queryVideoTask', { videoId: videoId }, { timeout: 60000 }).then(function(result) {
    if (result && result.success && result.data) {
      return { success: true, data: result.data }
    }
    return { success: false, error: (result && result.error) || '视频任务查询失败', data: result && result.data }
  }).catch(function(error) {
    return { success: false, error: error.message || '视频任务查询失败' }
  })
}

/**
 * 把「总时长」拆成多个可拼接的镜头（每段 4-12 秒，与云端 agnes-config.planVideoSegments 算法一致）
 * 例：20 秒 → [10, 10]；30 秒 → [10, 10, 10]；16 秒 → [8, 8]；12 秒 → [12]
 */
function planVideoSegments(totalSeconds) {
  var min = WCODE_CONFIG.VIDEO_SECONDS_MIN
  var max = WCODE_CONFIG.VIDEO_SECONDS_MAX
  var maxTotal = WCODE_CONFIG.VIDEO_MAX_TOTAL_SECONDS
  var total = Math.round(Number(totalSeconds) || 0)
  if (isNaN(total) || total <= 0) total = min
  total = Math.min(maxTotal, Math.max(min, total))

  var count = Math.max(1, Math.ceil(total / max))
  var base = Math.floor(total / count)
  var remainder = total % count
  var segments = []
  for (var i = 0; i < count; i++) {
    var seconds = base + (i < remainder ? 1 : 0)
    segments.push(Math.max(min, seconds))
  }
  return segments
}

module.exports = {
  WCODE_CONFIG: WCODE_CONFIG,
  chatCompletions: chatCompletions,
  generateStory: generateStory,
  generateQVersion: generateQVersion,
  generatePictureBook: generatePictureBook,
  buildQVersionPrompt: buildQVersionPrompt,
  saveImageAssetRecord: saveImageAssetRecord,
  getAsyncImageJob: getAsyncImageJob,
  processAsyncImageJob: processAsyncImageJob,
  generateStoryPages: generateStoryPages,
  transformImageForStory: transformImageForStory,
  optimizeImagePrompt: optimizeImagePrompt,
  generateImage: generateImage,
  createVideoTask: createVideoTask,
  queryVideoTask: queryVideoTask,
  planVideoSegments: planVideoSegments,
  callCloudFunctionRaw: callCloudFunctionRaw
}
