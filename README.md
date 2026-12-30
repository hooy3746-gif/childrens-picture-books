# 儿童绘本 · childrens-picture-books

「灵犀绘梦」—— 一个基于微信原生小程序 + 微信云开发的儿童 AI 绘本小程序。

## 功能

- **AI 故事 / 绘本生成**：ai-story-generator、picture-book-generator（上传孩子照片 → 生成 Q 版形象 → 逐页生成绘本插画）
- **AI 创意画板**：文生图 / 图生图（`pages/ai-drawing`）
- **绘本动画视频**：按总时长自动拆分为多个镜头（拼接模式），可用绘本插画或上传图片作为画面引导（`pages/picture-book-video`）
- **每日签到**：连续签到、本周签到日历、签到动效（`pages/daily-checkin`）
- **家长中心**：声音克隆（MiMo VoiceClone）、AI 音色设计（MiMo VoiceDesign）
- AI 语音聊天（agnes-3.0-flash 文本模型）、TTS 朗读（小米 MiMo TTS）、环保成就、成长报告等

## 目录结构

```
├─ app.js / app.json / app.wxss   小程序入口与全局样式
├─ pages/                          页面
├─ components/                     公共组件
├─ utils/                          API / 数据库 / 语音服务封装
├─ assets/                         静态资源
└─ cloudfunctions/                 微信云函数（Node.js）
   ├─ wcode-proxy/                 AI 代理：文本 / 图片 / 视频 / TTS / 聊天
   ├─ daily-checkin/               每日签到
   ├─ ai-image-job-worker/         图片异步任务处理
   └─ ...                          其他业务云函数
```

## 用到的 AI 模型

| 能力 | 模型 | 服务 |
| - | - | - |
| 文本（聊天、故事、提示词优化） | `agnes-3.0-flash` | Agnes AI |
| 图片（文生图 / 图生图 / 多图合成） | `agnes-image-2.5-flash` | Agnes AI |
| 视频（文生视频 / 参考图生视频） | `agnes-video-2.5-flash` | Agnes AI |
| 语音合成 / 声音克隆 / 音色设计 | `mimo-v2.5-tts` / `-voiceclone` / `-voicedesign` | 小米 MiMo |
| 语音识别 | `paraformer-v2` | wcode |

## 配置（重要）

出于安全考虑，仓库内的 API Key **已全部留空**。部署前请通过云函数**环境变量**（推荐）或部署时填写：

| 环境变量 | 说明 |
| - | - |
| `AGNES_API_KEY` | Agnes AI API Key（文本 / 图片 / 视频） |
| `MIMO_API_KEY` | 小米 MiMo TTS API Key |
| `WCODE_API_KEY` | wcode.net API Key（语音识别） |
| `WX_SECRET` | 微信小程序 AppSecret（wechat-login 云函数） |

对应配置文件：`cloudfunctions/wcode-proxy/config.json`、`agnes-config.json`、`tts-config.json`，`cloudfunctions/ai-image-job-worker/config.json`，`cloudfunctions/wechat-login/config.json`，以及 `cloudfunctions/functions-config.json`。

## 本地运行

1. 用微信开发者工具打开本目录（`project.config.json` 中为 AppID）。
2. 开通微信云开发，创建环境并上传 `cloudfunctions/` 下各云函数（需在各云函数目录执行 `npm install` 安装 `wx-server-sdk` 等依赖）。
3. 在云开发控制台配置上述环境变量后即可使用。
4. `cloudfunctions/init-database` 可初始化数据库集合。

## 声明

本项目仅用于学习与儿童绘本场景的技术演示，AI 生成内容请家长陪同儿童一起观看与使用。
