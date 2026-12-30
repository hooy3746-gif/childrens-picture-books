/**
 * Agnes AI 模型配置（云端专用）
 *
 * 文本模型：agnes-3.0-flash        https://www.agnes-ai.com/zh-Hans/docs/agnes-30-flash
 * 图片模型：agnes-image-2.5-flash  https://www.agnes-ai.com/zh-Hans/docs/agnes-image-25-flash
 * 视频模型：agnes-video-2.5-flash  https://www.agnes-ai.cn/zh-Hans/docs/agnes-video-25-flash
 *
 * 说明：
 * - API Key 优先读取云函数环境变量 AGNES_API_KEY，其次读取同目录 agnes-config.json 的 apiKey 字段。
 * - 切勿在日志中打印完整密钥。
 */

const AGNES_API_BASE = 'https://api.agnes-ai.cn'

const AGNES_ENDPOINTS = {
  // 文本：Chat Completions（OpenAI 兼容）
  chat: AGNES_API_BASE + '/v1/chat/completions',
  // 图片：文生图 / 图生图 / 多图合成 共用同一端点
  image: AGNES_API_BASE + '/v1/images/generations',
  // 视频：创建任务
  video: AGNES_API_BASE + '/v1/videos',
  // 视频：查询任务（video_id + model_name）
  videoQuery: AGNES_API_BASE + '/agnesapi'
}

const AGNES_MODELS = {
  TEXT: 'agnes-3.0-flash',
  IMAGE: 'agnes-image-2.5-flash',
  VIDEO: 'agnes-video-2.5-flash'
}

// 图片尺寸档位与宽高比（文档：尺寸与宽高比）
const AGNES_IMAGE_SIZES = ['1K', '2K', '3K', '4K']
const AGNES_IMAGE_DEFAULT_SIZE = '1K'
const AGNES_IMAGE_RATIOS = ['1:1', '3:4', '4:3', '16:9', '9:16', '2:3', '3:2', '21:9']
const AGNES_IMAGE_DEFAULT_RATIO = '1:1'
// 多图合成时参考图片上限（模型能力，非硬限制；超出时截断保护）
const AGNES_IMAGE_MAX_REFERENCE_IMAGES = 6
// 图片生成超时（文档：客户端超时建议 60s - 360s）
const AGNES_IMAGE_TIMEOUT_MS = 360000
// 文本模型超时
const AGNES_TEXT_TIMEOUT_MS = 120000

// 视频模型约束（文档：Agnes Video 2.5 Flash）
const AGNES_VIDEO = {
  SIZE: '720P',
  SECONDS_MIN: 4,
  SECONDS_MAX: 12,
  DEFAULT_SECONDS: 5,
  ASPECT_RATIOS: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
  DEFAULT_ASPECT_RATIO: '16:9',
  MAX_REFERENCE_IMAGES: 5,
  MAX_REFERENCE_AUDIOS: 3,
  MODES: ['text', 'keyframe', 'reference'],
  CREATE_TIMEOUT_MS: 120000,
  QUERY_TIMEOUT_MS: 60000,
  // 查询频率：文档建议 1-2 秒一次，但实测过频会 429，这里用 5 秒缓存 + 退避
  QUERY_MIN_INTERVAL_MS: 5000,
  MAX_TOTAL_SECONDS: 60
}

function readAgnesConfigFile() {
  try {
    return require('./agnes-config.json') || {}
  } catch (error) {
    try {
      const ttsConfig = require('./tts-config.json') || {}
      return ttsConfig.agnes || {}
    } catch (e) {
      return {}
    }
  }
}

function getAgnesApiKey() {
  const envKey = process.env.AGNES_API_KEY || process.env.TARO_APP_AGNES_API_KEY
  if (envKey && String(envKey).trim().length > 0) {
    return String(envKey).trim()
  }

  const conf = readAgnesConfigFile()
  if (conf && conf.apiKey) {
    return String(conf.apiKey).trim()
  }

  return ''
}

function clampNumber(value, min, max, fallback) {
  const num = Number(value)
  if (isNaN(num)) {
    return fallback
  }
  return Math.min(max, Math.max(min, num))
}

function normalizeImageSize(size) {
  if (!size) {
    return AGNES_IMAGE_DEFAULT_SIZE
  }
  const text = String(size).trim()
  const upper = text.toUpperCase()
  if (AGNES_IMAGE_SIZES.indexOf(upper) > -1) {
    return upper
  }
  // 兼容历史精确尺寸写法（如 1024x768）：按宽高关系映射到档位 + 比例
  return AGNES_IMAGE_DEFAULT_SIZE
}

function normalizeImageRatio(ratio, size) {
  if (ratio && AGNES_IMAGE_RATIOS.indexOf(String(ratio).trim()) > -1) {
    return String(ratio).trim()
  }
  // 兼容 1024x768 这类精确尺寸：推导最接近的宽高比
  if (size && typeof size === 'string' && /^\d+\s*[xX*]\s*\d+$/.test(size.trim())) {
    const parts = size.trim().toLowerCase().split(/[x*]/)
    const w = Number(parts[0])
    const h = Number(parts[1])
    if (w > 0 && h > 0) {
      const value = w / h
      const ratioCandidates = [
        { ratio: '1:1', v: 1 },
        { ratio: '3:4', v: 0.75 },
        { ratio: '4:3', v: 1.3333 },
        { ratio: '16:9', v: 1.7778 },
        { ratio: '9:16', v: 0.5625 },
        { ratio: '2:3', v: 0.6667 },
        { ratio: '3:2', v: 1.5 },
        { ratio: '21:9', v: 2.3333 }
      ]
      let best = ratioCandidates[0]
      let bestDiff = Math.abs(value - best.v)
      for (let i = 1; i < ratioCandidates.length; i++) {
        const diff = Math.abs(value - ratioCandidates[i].v)
        if (diff < bestDiff) {
          best = ratioCandidates[i]
          bestDiff = diff
        }
      }
      return best.ratio
    }
  }
  return AGNES_IMAGE_DEFAULT_RATIO
}

function normalizeAspectRatio(aspectRatio) {
  if (aspectRatio && AGNES_VIDEO.ASPECT_RATIOS.indexOf(String(aspectRatio).trim()) > -1) {
    return String(aspectRatio).trim()
  }
  return AGNES_VIDEO.DEFAULT_ASPECT_RATIO
}

/**
 * 把"总时长"拆成多个可拼接的片段（每段 4-12 秒，符合 agnes-video-2.5-flash 的 seconds 限制）
 * 例：20 秒 -> [10, 10]；30 秒 -> [10, 10, 10]；16 秒 -> [8, 8]；12 秒 -> [12]
 */
function planVideoSegments(totalSeconds) {
  const total = Math.round(clampNumber(totalSeconds, AGNES_VIDEO.SECONDS_MIN, AGNES_VIDEO.MAX_TOTAL_SECONDS, AGNES_VIDEO.DEFAULT_SECONDS))
  const count = Math.max(1, Math.ceil(total / AGNES_VIDEO.SECONDS_MAX))
  const base = Math.floor(total / count)
  const remainder = total % count
  const segments = []
  for (let i = 0; i < count; i++) {
    const seconds = base + (i < remainder ? 1 : 0)
    segments.push((seconds < AGNES_VIDEO.SECONDS_MIN ? AGNES_VIDEO.SECONDS_MIN : seconds))
  }
  return segments
}

// 不同片段使用不同运镜，让拼接后的画面更有绘本动画的节奏感
const VIDEO_CAMERA_MOTIONS = [
  '镜头缓缓推近，画面主体有自然的细微动作',
  '镜头从左向右平滑横移，展现更多环境细节',
  '镜头缓缓拉远，呈现完整温馨的场景',
  '镜头轻轻上摇，从角色过渡到明亮的环境',
  '镜头缓慢环绕主体，光影柔和流动',
  '镜头微微下降并聚焦角色表情，气氛温暖'
]

/* ============================================================
 * 提示词引导（参考 agnes-30-flash 文档，用文本模型优化用户输入）
 * 文档推荐结构：
 *   文生图：[主体] + [场景 / 环境] + [风格] + [光照] + [构图] + [质量要求]
 *   图生图：[改变要求] + [新风格 / 场景] + [需要添加或移除的元素] + [需要保留的元素]
 *   多图合成：[参考图角色] + [目标场景] + [图像之间的关系] + [风格 / 光照 / 构图]
 * ============================================================ */

const CHILDREN_BOOK_STYLE = '儿童绘本插画风格，色彩温暖明亮、线条圆润、画面干净有童趣'

function buildPromptOptimizeSystemPrompt(mode) {
  const common = [
    '你是一位资深的 AI 绘画提示词专家，擅长把用户简短的想法改写成可直接用于图像生成模型的高质量中文提示词。',
    '图像生成模型：Agnes Image 2.5 Flash（擅长高信息密度图像、复杂视觉细节和语义对齐）。',
    '',
    '必须严格按照下面的结构组织优化后的提示词（用自然流畅的中文句子表达，不要输出方括号标记本身，也不要分点列举）：'
  ]

  if (mode === 'img2img') {
    common.push('图生图（参考图改图）：[改变要求] + [新风格 / 场景] + [需要添加或移除的元素] + [需要保留的元素]')
  } else if (mode === 'compose') {
    common.push('多图合成：[参考图角色] + [目标场景] + [图像之间的关系] + [风格 / 光照 / 构图]')
  } else {
    common.push('文生图：[主体] + [场景 / 环境] + [风格] + [光照] + [构图] + [质量要求]')
  }

  common.push(
    '',
    '写作要求：',
    '1. 保留用户的核心意图与主题，不要擅自更换主体；',
    '2. 默认面向 3-8 岁儿童绘本：温暖治愈、色彩柔和但不单调、造型可爱、适合亲子阅读；',
    '3. 补充具体细节：角色的动作与表情、场景环境、光线氛围、画面构图与视角；',
    '4. 提升视觉信息密度：画面层次丰富但不杂乱，有小细节可以慢慢发现；',
    '5. 图生图 / 多图合成时，必须写明需要保留的内容（如角色形象、构图、画风），避免改变主体；',
    '6. 只输出优化后的提示词正文，中文，60-150 字，不要解释、不要引号、不要标题、不要换行。'
  )

  return common.join('\n')
}

function buildPromptOptimizeUserPrompt(options) {
  const opts = options || {}
  const mode = opts.mode || 'text2img'
  const parts = []
  parts.push('用户原始输入：' + (opts.userPrompt || ''))
  if (opts.style) {
    parts.push('期望风格：' + opts.style)
  }
  if (opts.context) {
    parts.push('补充背景：' + opts.context)
  }
  if (mode === 'img2img') {
    parts.push('注意：这是图生图场景，请在提示词中说明保留参考图的主体形象与整体构图，只做用户要求的改变。')
  } else if (mode === 'compose') {
    parts.push('注意：这是多图合成场景，请说明每张参考图扮演的角色以及它们如何组合。')
  }
  parts.push('请直接输出优化后的提示词：')
  return parts.join('\n')
}

/**
 * 清洗文本模型返回的提示词
 */
function sanitizeOptimizedPrompt(text, fallback) {
  let result = String(text || '').trim()
  if (!result) {
    return fallback || ''
  }
  // 去掉模型可能加上的引号 / 前缀
  result = result.replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/g, '')
  result = result.replace(/^(优化后的?提示词|提示词|Prompt)\s*[:：]\s*/i, '')
  result = result.replace(/\s+/g, ' ').trim()
  if (result.length > 400) {
    result = result.substring(0, 400)
  }
  if (result.length < 4) {
    return fallback || ''
  }
  return result
}

module.exports = {
  AGNES_API_BASE,
  AGNES_ENDPOINTS,
  AGNES_MODELS,
  AGNES_IMAGE_SIZES,
  AGNES_IMAGE_DEFAULT_SIZE,
  AGNES_IMAGE_RATIOS,
  AGNES_IMAGE_DEFAULT_RATIO,
  AGNES_IMAGE_MAX_REFERENCE_IMAGES,
  AGNES_IMAGE_TIMEOUT_MS,
  AGNES_TEXT_TIMEOUT_MS,
  AGNES_VIDEO,
  CHILDREN_BOOK_STYLE,
  VIDEO_CAMERA_MOTIONS,
  getAgnesApiKey,
  clampNumber,
  normalizeImageSize,
  normalizeImageRatio,
  normalizeAspectRatio,
  planVideoSegments,
  buildPromptOptimizeSystemPrompt,
  buildPromptOptimizeUserPrompt,
  sanitizeOptimizedPrompt
}
