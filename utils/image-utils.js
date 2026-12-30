/**
 * 图片加载工具 - 原生小程序版
 * 处理图片加载失败、提供备用图片，自动过滤不稳定的图片源
 */

// 备用图片列表（使用稳定的、可访问的图片）
const FALLBACK_IMAGES = [
  'https://miaoda-site-img.cdn.bcebos.com/images/8c7a7489-b04c-49f5-88f1-07ce36833771.jpg',
  'https://miaoda-site-img.cdn.bcebos.com/images/74b4c7e3-dffc-4983-a6b8-9e733aa56c2d.jpg',
  'https://miaoda-site-img.cdn.bcebos.com/images/277bdc36-1117-4af3-aab7-f48f24106a47.jpg',
  'https://miaoda-site-img.cdn.bcebos.com/images/09dac278-3ab7-4890-b4e0-0f608cfd40be.jpg',
  'https://miaoda-site-img.cdn.bcebos.com/images/3381caed-98b4-4b89-bf5e-c4a2fd0d10e9.jpg',
  'https://miaoda-site-img.cdn.bcebos.com/images/415c8653-cb04-4cbf-834c-ee4f0c16a5d4.jpg',
  'https://miaoda-site-img.cdn.bcebos.com/images/ccfd5613-a60c-4a2b-9b9f-a36014f60329.jpg'
]

// 需要过滤的不稳定图片域名
const UNSTABLE_DOMAINS = ['pixabay.com', 'unsplash.com', 'images.unsplash.com', 'cdn.pixabay.com']

// 获取随机备用图片
export function getRandomFallbackImage() {
  const index = Math.floor(Math.random() * FALLBACK_IMAGES.length)
  return FALLBACK_IMAGES[index]
}

// 根据故事 ID 获取固定的备用图片
export function getFallbackImageByStoryId(storyId) {
  let hash = 0
  for (let i = 0; i < storyId.length; i++) {
    const char = storyId.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash = hash & hash
  }
  const index = Math.abs(hash) % FALLBACK_IMAGES.length
  return FALLBACK_IMAGES[index]
}

// 检查图片 URL 是否有效
export function isValidImageUrl(url) {
  if (!url) return false
  if (url.startsWith('cloud://')) return true
  if (url.startsWith('/')) return true

  try {
    new URL(url)
  } catch {
    return false
  }

  for (const domain of UNSTABLE_DOMAINS) {
    if (url.includes(domain)) {
      console.log('[图片工具] 过滤不稳定图片源:', url)
      return false
    }
  }

  const trustedDomains = ['miaoda-site-img.cdn.bcebos.com', 'bcebos.com', 'qpic.cn', 'wx.qlogo.cn']
  let isTrusted = false
  for (const domain of trustedDomains) {
    if (url.includes(domain)) {
      isTrusted = true
      break
    }
  }

  if (!isTrusted) {
    console.log('[图片工具] 过滤不可信图片源:', url)
    return false
  }

  return true
}

// 获取安全的图片 URL
export function getSafeImageUrl(originalUrl, storyId) {
  if (isValidImageUrl(originalUrl)) {
    return originalUrl
  }

  console.log('[图片工具] 使用备用图片替换:', originalUrl)
  if (storyId) {
    return getFallbackImageByStoryId(storyId)
  }
  return getRandomFallbackImage()
}

// 处理图片加载错误
export function handleImageError(event, storyId) {
  console.log('[图片工具] 图片加载失败:', event)
  const fallbackUrl = storyId ? getFallbackImageByStoryId(storyId) : getRandomFallbackImage()
  return fallbackUrl
}
