# Agnes 模型接入 + 绘本视频 + 每日签到 + 家长中心声音设计 变更说明

> 本次改动涉及：文本模型 / 图片模型 / 视频接口 / 提示词引导 / 每日签到 / 家长中心声音克隆与音色设计。

## 一、模型与接口替换（云端 `ai-proxy`）

| 能力 | 之前 | 现在 | 模型 |
| - | - | - | - |
| 文本（聊天、故事生成、提示词优化） | 旧第三方代理 | `https://api.agnes-ai.cn/v1/chat/completions` | `agnes-3.0-flash` |
| 文生图 | 旧第三方代理 | `https://api.agnes-ai.cn/v1/images/generations` | `agnes-image-2.5-flash` |
| 图生图 / 多图合成 | 旧第三方代理 | 同上（`extra_body.image`） | `agnes-image-2.5-flash` |
| 视频（新增） | — | 创建 `POST /v1/videos`，查询 `GET /agnesapi?video_id=&model_name=` | `agnes-video-2.5-flash` |
| 语音识别 | 旧第三方代理 | 小米 MiMo：`POST https://api.xiaomimimo.com/v1/chat/completions`（`input_audio` 内容块） | `mimo-v2.5-asr` |
| TTS | 小米 MiMo（新密钥） | 不变 | mimo-v2.5-tts / -voiceclone / -voicedesign |

新增文件（`cloudfunctions/ai-proxy/`）：

- `agnes-config.js`：Agnes 端点、模型名、尺寸/比例约束、视频分段算法 `planVideoSegments`、提示词优化 system prompt（按文档推荐结构）。
- `agnes-client.js`：文本 / 图片 / 视频 / 提示词优化的 HTTPS 客户端。
- `agnes-config.json`：Agnes API Key（同时写入 `config.json` 的 `AGNES_API_KEY` 环境变量，云函数优先读环境变量）。

`ai-proxy.js` 的改动：

- 文本动作 `chatCompletions` / `streamChat` 走 `handleAgnesChatCompletions` / `handleStreamChat`（`agnes-3.0-flash`）；图片动作走 `handleVisionTransformFromCloud` / `handleTextToImageGenerateToCloud`（`agnes-image-2.5-flash`）；
- 旧第三方代理的通用转发分支、相关 API Key 环境变量与配置已全部移除（旧平台的 key 读取函数、配置段、旧平台诊断文档一并清理）；
- 语音识别 `audioToText` / `recognizeVoiceWithFileID` 改走小米 MiMo `mimo-v2.5-asr`：录音下载 → Data URI → `chat/completions` 的 `input_audio` 内容块；
- `handleVisionTransformFromCloud`（图生图）改为 Agnes 图片接口 + `extra_body.image`，云存储图片下载后转 Data URI Base64 传入；
- `handleTextToImageGenerateToCloud`（文生图 / 图生图 / 多图合成）改为 Agnes 图片接口（`size` 档位 + `ratio`，`response_format` 放进 `extra_body`，不再传 `tags:["img2img"]`）；
- `handleStreamChat`、新增 `handleAgnesChatCompletions` 走 `agnes-3.0-flash`；
- 新增 `handleOptimizeImagePrompt`：用 `agnes-3.0-flash` 把用户输入改写成推荐结构
  文生图 `主体 + 场景/环境 + 风格 + 光照 + 构图 + 质量要求`，图生图 `改变要求 + 新风格/场景 + 需增删元素 + 需保留元素`；
- 新增 `handleCreateVideoTask` / `handleQueryVideoTask`：`agnes-video-2.5-flash`，`size` 固定 `720P`，`seconds` 4-12，`mode` text/reference/keyframe，`reference` 最多 5 张图；任务记录在 `ai_video_jobs`，同一任务 5 秒内只查一次（避免 429），429 时回退缓存状态；
- 语音克隆请求改为文档格式：`audio.voice = "data:audio/wav;base64,..."`，`messages=[{role:'user',content:风格指令},{role:'assistant',content:文本}]`；新增 `mimo-v2.5-tts-voicedesign` 分支（user 消息 = 音色描述）。
- `ai-image-job-worker/ai-proxy.js`、`wechat-login/ai-proxy.js` 两个副本同步接入 Agnes（同样拷贝了 agnes-*.js / agnes-config.json）。

密钥：

- Agnes：`AGNES_API_KEY`（ai-proxy / ai-image-job-worker / wechat-login 的 `config.json` + `agnes-config.json`）。
- MiMo：`MIMO_API_KEY`、`tts-config.json.mimo.apiKey` 已换成新密钥（通过云函数环境变量 `MIMO_API_KEY` 配置）。

## 二、前端（小程序）

### 1. `utils/ai-api.js`

- `AI_CONFIG.LLM_MODEL = 'agnes-3.0-flash'`、`IMAGE_MODEL = 'agnes-image-2.5-flash'`、`VIDEO_MODEL = 'agnes-video-2.5-flash'`；
- 新增 `optimizeImagePrompt()`（提示词润色，失败回退原提示词）、`generateImage()`（文生图 / 图生图 / 多图合成）、`createVideoTask()`、`queryVideoTask()`、`planVideoSegments()`；
- `generateQVersion()`、`transformImageForStory()` 先润色提示词再走 Agnes 图生图（`size:1K, ratio:1:1`）。

### 2. 新页面 `pages/ai-drawing`（AI 创意画板）—— 文生图 + 图生图

- 模式切换：文生图 / 图生图（上传参考图 → 上传云存储 → `extra_body.image`）；
- 提示词输入 + 灵感词条 + “✨ AI 帮我润色提示词”（`optimizeImagePrompt`）；
- 比例（1:1 / 3:4 / 4:3 / 16:9 / 9:16 / 2:3）+ 清晰度（1K / 2K）；
- 生成结果可预览、再生成、保存到相册。

### 3. 新页面 `pages/picture-book-video`（绘本动画视频 · 拼接模式）

- 选择绘本（或从绘本详情带 `bookId` 进入）、选择「绘本插画 / 我的图片」作为**画面引导**（参考图）；
- 选择总时长（4-60 秒，快捷 8/12/16/20/24/30 + 滑块），按 `seconds 4-12` 自动拆镜头：
  20 秒 → 10+10；30 秒 → 10+10+10；16 秒 → 8+8；
- 每个镜头 `createVideoTask`（有引导图 → `mode: reference` + `images:[图]`，否则 `mode: text`）→ 轮询 `queryVideoTask` → 全部完成后按镜头顺序自动连续播放（拼接播放）；
- 结果写入绘本 `video_urls / video_segment_seconds / video_seconds / video_aspect_ratio`（`dbService.updatePictureBookVideo`）。

### 4. 新页面 `pages/daily-checkin`（每日签到）

- 云函数 `daily-checkin`（集合 `daily_checkins`）：`getStatus` / `checkIn`，幂等（同一天不重复计数），
  返回本周日历（周一到周日）、当前连续天数、最长连续、累计天数；
- 首页顶部新增签到横幅（显示今日是否已签 + 连续天数，点击进入签到页）；`utils/checkin-service.js` 封装调用；
- 签到页为儿童绘本高级主题（奶油底 + 暖金/珊瑚橙/薄荷绿/天蓝/淡紫点缀），含：云朵/星星漂浮闪烁、今日呼吸光环、
  签到按钮呼吸、光带扫过、签到成功弹层缩放弹出、24 粒彩带粒子下落、连续天数弹跳等动效。

### 5. 首页 / 绘本详情入口

- 首页新增卡片：`AI 创意画板`、`绘本动画视频`；
- 绘本详情页新增「生成绘本动画视频 / 查看动画」按钮，已生成的 `video_urls` 直接内嵌展示；
- `app.json` 注册 3 个新页面。

### 6. 家长中心：声音克隆 + AI 音色设计

- 修复 `voice-service`：`synthesizeWithClone` 支持对象入参并返回 Promise（`audioUrl`），异步任务 action 名改为云端真实存在的 `submitTtsJob` / `getTtsJobResult`；
- 新增 `synthesizeVoiceDesign()`（`mimo-v2.5-tts-voicedesign`）与 6 个音色预设；
- 家长中心新增「✨ AI 音色设计」卡片：预设音色 + 描述输入 + 试听文本 → 生成试听 → 保存为「我的声音」（`voice_features.clone_model='mimo-v2.5-tts-voicedesign'`、`design_prompt`），可点「克隆测试」用设计音色合成任意文本；
- 克隆测试对 `voicedesign` 类型配置自动走音色设计合成，对 `voiceclone` 走克隆合成。

## 三、实测（已真实调用 Agnes / MiMo）

- `agnes-3.0-flash` chat completions：200 ✅
- `agnes-image-2.5-flash` 文生图 1K 1:1 url 输出：200，约 9s ✅
- 图生图（公网 URL 输入）：200，约 7.5s ✅
- 图生图（Data URI Base64 输入，2.59MB dataUri）：200，约 12s ✅
- `agnes-video-2.5-flash` 创建 + 查询：创建 200；轮询到 completed（4 秒片段约 3 分钟）返回顶层 `url` ✅（过频轮询会 429，已做 5 秒查询缓存）
- MiMo：`mimo-v2.5-tts`（标准）、`mimo-v2.5-tts-voicedesign`（约 7s）、`mimo-v2.5-tts-voiceclone`（audio.voice 传 data URI，约 3.5s）均 200 ✅
- 云函数 handler 本地冒烟：optimizeImagePrompt / chatCompletions / textToImageGenerateToCloud / visionTransformFromCloud 均成功；`daily-checkin` 逻辑（幂等、连续、断签、周历）通过 mock 测试 ✅

## 四、部署注意

1. 重新上传云函数：`ai-proxy`（新增 agnes-*.js / agnes-config.json）、`ai-image-job-worker`、`wechat-login`；
2. 新增并上传云函数：`daily-checkin`（`cloudfunctions/daily-checkin`）；
3. 集合 `daily_checkins`、`ai_video_jobs` 会在首次调用时自动创建（`init-database` 的 COLLECTIONS 也已加入）；
4. 若云开发控制台环境变量里旧值还在，请确认 `AGNES_API_KEY`、`MIMO_API_KEY` 为新值（配置文件已写好）。
