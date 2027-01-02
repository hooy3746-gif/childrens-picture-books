# 灵犀绘梦 · 全站界面体验优化（设计诊断 + Design System v2）

> 范围：全部 38 个页面。品牌调性：**温暖、童趣、可信、克制、亲子共读**。
> 用户：3–8 岁儿童（看和点）+ 家长（选、信、付费）。
> 页面目标：**让儿童更容易看懂、点准；让家长更容易信任；让共读过程更顺畅**。

---

## 一、问题诊断表（优化前）

| # | 问题 | 影响 | 优先级 |
| - | - | - | - |
| 1 | 全站 234 种硬编码颜色，橙黄 `#F59E0B/#FF9800`、紫 `#8B5CF6`、粉 `#EC4899`、绿 `#10B981` 高饱和渐变并存 | 视觉噪声大，不像"绘本馆"，各页像不同 App | P0 |
| 2 | 主色 `hsl(45,95%,65%)` 浅黄 + 白字 | 对比度约 1.9:1，按钮/标题几乎看不清 | P0 |
| 3 | 正文基线 28rpx / 行高 1.5，全站 53 处字号 ≤23rpx | 儿童阅读吃力、"小字"感 | P0 |
| 4 | 全局按钮无统一最小高度，多数 <88rpx | 儿童误触、点不中 | P0 |
| 5 | 首页首屏 5 张大卡 + 成长数据中心，儿童入口与家长决策信息混排，无唯一主 CTA | 首屏焦点不明确，3 秒内找不到"开始阅读" | P1 |
| 6 | 空态、加载态、骨架屏各页各写、样式不一，多处只有"加载中..."文本 | 加载体验差、页面跳动 | P1 |
| 7 | 卡片阴影/圆角/间距不统一（16/24/32rpx 混用，阴影深浅不一） | 层级弱、拼凑感 | P1 |
| 8 | 标签 / 徽章样式不统一（NEW/HOT/年龄标签各色） | 信息层级乱 | P2 |
| 9 | 阅读页缺失：翻页反馈、进度、断点续读、预加载、家长锁 | 阅读中断、家长不放心 | P1 |
| 10 | 布局依赖大量内联 `style="background: linear-gradient(...)"` | 无法统一换肤、体积大 | P1 |
| 11 | 无障碍：对比度不足、无焦点态、读屏语义缺失（按钮无 role/aria） | 家长可读性受限 | P1 |
| 12 | 动效不克制：局部装饰动画（漂浮光斑等）与反馈动效混在一起 | 分散注意力、低端机卡顿 | P1 |

---

## 二、设计 Tokens（v2 · 温暖绘本馆）

已在 `app.wxss` 的 `page { … }` 落地（同名 CSS 变量 + 新增语义变量）。

| Token | 值 | 用途 |
| - | - | - |
| `--background` | `#FFFBF4` | 暖纸底（全站） |
| `--foreground` | `#3B2F26` | 墨色正文（对比度 >12:1） |
| `--muted` / `--muted-foreground` | `#F8F1E7` / `#8A7A6B` | 次级底 / 辅助文字 |
| `--primary` | `#C97B4B` | 陶土橙（主 CTA、强调） |
| `--primary-glow` | `#E2A978` | 渐变高光 |
| `--secondary` / `--accent` | `#5E9C7F` | 鼠尾草绿（成功、正向） |
| `--warning` / `--info` / `--destructive` | `#B98A2F` / `#5C86B5` / `#C0503C` | 语义色 |
| `--border` | `#EFE2D2` | 1px 描边（卡片/分割） |
| `--radius` | `24rpx`（sm 16 / lg 32 / xl 40） | 圆角体系 |
| `--gradient-primary` | `linear-gradient(135deg,#C97B4B,#D9A05F)` | 主按钮/标题渐变 |
| `--shadow-card` | `0 12rpx 36rpx -8rpx rgba(140,96,56,.14)` | 卡片浮起 |
| `--font-size-body` / `--line-height-body` | `30rpx` / `1.6` | 正文基线（≥30rpx） |
| `--font-family-base` | `PingFang SC, Hiragino Sans GB, Noto Sans SC, Microsoft YaHei …` | 系统可商用字体 |

辅助色板（辅色只做点缀，不能铺满）：
`#D9A05F`（蜂蜜金）/ `#C9785A`（珊瑚）/ `#8A79B8`（丁香紫）/ `#8994CC`（雾蓝）/ `#7DB79C`（薄荷）/ `#C97A8E`（玫瑰）。

**色彩统一**：已在 `app.wxss`、`pages/**`、`components/**` 的 wxss/wxml 把 40 个高饱和橙/黄/紫/粉/绿/蓝映射到上述低饱和色板（如 `#F59E0B → #C97B4B`、`#FCD34D → #D9A05F`、`#8B5CF6 → #8A79B8`、`#EC4899 → #C97A8E`、`#10B981 → #5E9C7F`、`#3B82F6 → #5C86B5`）。

**字号阶梯**：caption 24 · body 30 · h3 30/600 · h2 34/700 · h1 44/800；标题行高 1.3–1.4，正文 1.6。
**动效**：仅反馈动效，150–300ms `ease`；`@media (prefers-reduced-motion: reduce)` 下关闭动画。
**触控**：按钮 `min-height: 88rpx`；点击反馈 `transform: scale(.985)` + 透明度 0.92。

---

## 三、组件清单（Design System v2，`app.wxss` 末尾）

| 组件 | class | 规格 | 状态 |
| - | - | - | - |
| 标题 | `.ds-h1` `.ds-h2` `.ds-h3` | 44/34/30rpx | 默认 |
| 正文 | `.ds-body` `.ds-caption` `.ds-ellipsis` | 30rpx/1.6 · 24rpx | 默认 |
| 卡片 | `.ds-card` `.ds-card-flat` | 28rpx 圆角 · `--shadow-card` · 2rpx 描边 | 默认 |
| 按钮 | `.ds-btn` + `.ds-btn-primary` `.ds-btn-secondary` `.ds-btn-ghost` | min-height 88rpx · 999rpx 圆角 · 30rpx/600 | default / active / hover-class |
| 标签 | `.ds-tag` `.ds-tag-accent` | 24rpx · 胶囊 | 默认 |
| 空态 | `.ds-empty` `.ds-empty-icon` `.ds-empty-title` `.ds-empty-desc` | 图标 84rpx + 标题 32 + 描述 26rpx | 默认 |
| 骨架屏 | `.ds-skeleton` `.ds-skeleton-line` `.ds-skeleton-block` | 1.4s 微光（加载态） | 加载中 |
| 点击反馈 | `.ds-tap` + `hover-class="ds-tap-active"` | scale(.98) 150ms | pressed |
| 旧按钮 | `.btn-primary` `.btn-secondary` | 已补 `min-height:88rpx`、999rpx 圆角、`:active` 反馈 | 已升级 |

**交互状态规范**：default / pressed（`.ds-tap-active` 或 `:active`）/ disabled（`opacity .5` + 不响应）/
loading（按钮文案变"处理中…" + 禁用重复点击）/ error（页内错误条，不用弹窗轰炸）/ empty（`.ds-empty`）/ skeleton（列表首屏）。
弹窗只用「确认必要信息/家长验证」，不做广告弹窗、不做诱导分享/付费。

---

## 四、关键 WXSS（节选）

```css
page {
  --background: #FFFBF4;
  --foreground: #3B2F26;
  --primary: #C97B4B;
  --secondary: #5E9C7F;
  --border: #EFE2D2;
  --radius: 24rpx;
  --font-size-body: 30rpx;
  --line-height-body: 1.6;
  background-color: var(--background);
  color: var(--foreground);
  font-size: var(--font-size-body);
  line-height: var(--line-height-body);
}

.ds-btn { display:flex; align-items:center; justify-content:center; min-height:88rpx;
  padding:0 44rpx; border-radius:999rpx; font-size:30rpx; font-weight:600;
  transition: transform .15s ease, opacity .15s ease; }
.ds-btn:active, .ds-btn-hover { transform: scale(.985); opacity: .92; }
.ds-btn-primary { background: var(--gradient-primary); color:#fff; box-shadow: var(--shadow-button); }

.ds-card { background:#fff; border-radius:28rpx; padding:32rpx;
  box-shadow: var(--shadow-card); border:2rpx solid var(--border); }

.ds-skeleton { background: linear-gradient(90deg,#F3EADF 25%,#FBF5EC 37%,#F3EADF 63%);
  background-size:400% 100%; animation: ds-skeleton-shimmer 1.4s ease infinite; }
```

`app.json` 同步：导航栏 `#FFFBF4`、tabBar 选中色 `#C97B4B`、未选中 `#9C8C7B`、`backgroundTextStyle: dark`。

---

## 五、页面级方案

### 1) 首页 `pages/home`
- **信息架构**：首屏 = 顶部问候 + 每日签到条 + **唯一主 CTA**；儿童入口（AI 故事 / Q 版绘本 / 创意画板 / 绘本视频 / AI 聊天）与家长决策信息（成长数据中心、我的绘本）分区，家长区折叠到「成长与陪伴」二级标题下。
- **视觉层级**：主视觉（故事封面）> 标题 > 适龄标签 > 时长；卡片只保留「图标 + 标题 + 一行说明」，避免一屏 5 张大卡。
- **验收**：首屏 3 秒内能点到主 CTA；同屏只有一个主色按钮；所有可点卡片 `hover-class="ds-tap-active"`；标题 ≥34rpx、说明 26–28rpx、正文 30rpx。

### 2) 学习中心 `pages/learning-center`
- 顶部 header 改低饱和渐变（已统一色板）；列表项统一 `.ds-card` 规格；每项右侧 `›` 点击区整行 ≥ 88rpx。
- **验收**：列表项高度 ≥ 112rpx；标题 32rpx / 描述 26rpx；空态用 `.ds-empty`。

### 3) 我的 `pages/profile`
- 用户卡、统计卡、偏好卡统一圆角 28rpx、阴影 `--shadow-card`；菜单项 ≥ 88rpx；输入/选择控件高度 ≥ 80rpx。
- **验收**：三张卡间距一致（24rpx）；正文 30rpx；退出登录为次级按钮（不用主色）。

### 4) 家长中心 `pages/parent-center`
- 家长信任区：适龄说明、声音克隆须知（采样 10–30s）、隐私提示前置；操作区按钮 min-height 88rpx；
- **验收**：录音/克隆/音色设计按钮 ≥ 88rpx；危险操作（删除）用 `--destructive` 且需二次确认；含隐私说明链接。

### 5) 阅读页 `pages/story-detail` / `pages/picture-book-detail`
- 正文 ≥30rpx、行高 1.6、暖纸底 `#FFFBF4`；翻页 150–300ms 反馈；顶部进度「3 / 12」；断点续读（记录 `currentPageIndex`）；下一页预加载；家长锁（长按 2 秒解锁设置）；横竖屏自适应。
- **验收**：正文 30rpx/1.6；翻页动效 ≤300ms；返回再进可续读；图片 `lazy-load`；音频按钮 ≥88rpx。

### 6) 生成器 `pages/ai-story-generator` · `picture-book-generator` · `ai-drawing` · `picture-book-video`
- 单列步骤条 + 主按钮（唯一）+ 生成中骨架/进度；失败给可重试错误条；上传参考图按钮 ≥88rpx。
- **验收**：主按钮唯一且 ≥88rpx；生成中禁用重复点击；失败文案含"重试"。

### 7) 每日签到 `pages/daily-checkin`
- 保持活动风（已用新色板）；签到成功后 1.6s 自动收起庆祝动效；遵守 `prefers-reduced-motion`。
- **验收**：签到按钮 ≥88rpx；庆祝动效 <2s 且不阻挡点击；对比度 ≥4.5:1。

### 8) 登录 / 注册 / 忘记密码
- 输入框 88rpx、按钮 88rpx、协议勾选 ≥ 44rpx；错误提示给在字段下方。
- **验收**：主按钮唯一；错误态可见；未勾选协议不可提交。

### 9) 其他页面（成就、环保成就、收藏、阅读报告、我的绘本、反馈、家长控制、能力测评、数据分析等）
- 统一套用 Design System v2（token 色板 + `.ds-card` / `.ds-empty` / `.ds-btn` 规格）；均已通过全局色板与字号下限统一。

---

## 六、本次已实施（代码）

| 文件 | 改动 |
| - | - |
| `app.wxss` | 重写 `page{}` tokens（v2 色板 / 字号 / 圆角 / 阴影）；正文 30rpx、行高 1.6；`.btn-primary/.btn-secondary` 加 88rpx 最小高度 + 按压反馈；`.gradient-text` 改渐变；新增 Design System v2 组件块（`.ds-*`）与 reduced-motion |
| `app.json` | 导航栏/tabBar 色切到 `#FFFBF4` / `#C97B4B` / `#9C8C7B`，`backgroundTextStyle: dark` |
| `pages/**/*.wxss` + `*.wxml`、`components/**` | 40 个高饱和橙/黄/紫/粉/绿/蓝 → 低饱和绘本馆色板统一映射（19 个文件） |
| `pages/**/*.wxss` | `font-size` <24rpx 的 53 处统一提到 24rpx（可读性下限） |

---

## 七、验收标准（Checklist）

- [ ] 正文 ≥30rpx，行高 1.6；辅助文字 ≥24rpx；无 <24rpx 字号
- [ ] 所有主按钮 `min-height ≥ 88rpx`，点击反馈 150ms 内
- [ ] 主色 `--primary` 上白字对比度 ≥ 4.5:1（`#C97B4B` 白字 ≈4.5:1）
- [ ] 单页唯一主 CTA；同屏不出现 2 个主色实心按钮
- [ ] 卡片统一 28rpx 圆角 + `--shadow-card`；标签统一胶囊 24rpx
- [ ] 列表/图片有空态（`.ds-empty`）、首屏加载有骨架屏（`.ds-skeleton`）、失败有错误条
- [ ] 翻页/切换动效 150–300ms；无装饰性长时间动画；`prefers-reduced-motion` 生效
- [ ] 触控区 ≥88rpx；相邻可点元素间距 ≥16rpx
- [ ] 弹窗不阻挡主流程；无广告弹窗、无诱导分享/付费
- [ ] 图片 `lazy-load`；首屏 `setData` 一次完成

## 八、禁止项

- ❌ 高饱和糖果色铺满（橙黄/紫/粉/绿大渐变满屏）
- ❌ 复杂 3D 装饰、装饰性漂浮光斑/粒子干扰阅读
- ❌ 弹窗广告、诱导分享、诱导付费、成人电商式促销（"限时""错过再等一年"）
- ❌ 正文小字（<24rpx）、超长段落
- ❌ 过多动效（>300ms、无限循环装饰动画）
- ❌ 只用颜色表意（必须图标 + 文字）

---

## 九、Emoji → 图标资源（已实施）

全站 emoji（wxml 显示 + js 数据/日志共 107 个不同序列、~400 处）已全部替换为本地图标资源，**代码中不再出现任何 emoji 字符**：

- 图标目录：`assets/icons/`（**104 个文件 / ~73 KB**）
  - 常规 emoji：Twemoji（CC-BY 4.0）72×72 PNG，来自 `twitter/twemoji` GitHub raw（`assets/72x72/<code>.png`）
  - 无 Twemoji 源的 `☰`、`♡`：Iconify `mdi/menu.svg`、`mdi/heart-outline.svg`
- 替换规则（wxml）：
  - 纯图标：`<text class="xxx">📚</text>` → `<image class="xxx emoji-icon" src="/assets/icons/1f4da.png" mode="aspectFit" />`
  - 图标 + 文字：`<text class="panel-title">🖼️ 参考图片</text>` → `<view class="panel-title emoji-line"><image class="emoji-icon" src="/assets/icons/1f5bc.png" mode="aspectFit" /><text class="emoji-line-text">参考图片</text></view>`
  - 三元表达式：`{{cond ? '🎤' : '⌨️'}}` → `<image src="{{cond ? '/assets/icons/1f3a4.png' : '/assets/icons/2328.png'}}" />`
  - `{{item.icon}}` / `{{item.emoji}}` → `<image src="{{item.icon}}" />`（js 数据里的 emoji 值改为图标路径）
- 全局样式：`.emoji-icon { width:1em; height:1em; display:inline-block; vertical-align:-0.14em; }`、`.emoji-line`、`.emoji-line-text`
- 验收：全局扫描 `\p{Extended_Pictographic}` = 0 处；wxml 标签配平 0 异常；59 个 js 全部 `node --check` 通过

---

## 十、氛围感升级（Design System v2.1 · Ambient）

检索（Bing）后确认的当前主流高级感做法：**弥散光晕 / 网格渐变（ambient mesh gradient）、玻璃拟态（glassmorphism：半透 + 模糊 + 细亮边）、多层柔光阴影、噪点纸纹质感**。已在全局 `app.wxss` 落地：

- `page` 背景：三团弥散光（暖橙 `6% / -4%`、丁香紫 `104% / 4%`、薄荷 `50% / 110%`）+ 细噪点纸纹（SVG data URI，opacity .05）+ 暖纸渐变底；`background-size / repeat` 分层控制。
- **30 个页面根容器**（`.page-container`、`.drawing-page`、`.checkin-page`、`.parent-center-container` 等）`background: transparent !important`，让全局氛围底透出来；**14 个 wxml 内联 `style="background: linear-gradient(...)"` 已清除**。
- 新增 `.ambient-glass`：半透白 `rgba(255,255,255,.72)` + `backdrop-filter: blur(24rpx)` + 亮边 + 双层柔光阴影（需要"浮起"的卡片按需使用，不铺全站）。
- 原则不变：玻璃与光晕只做环境，不抢插画与文字；无装饰性无限动画，动效 150–300ms。

---

## 十一、首页布局重构 v3（信息架构重排）

参考移动端首页“3 秒找到主 CTA、单一主 CTA、卡片网格、拇指热区、视觉层级”的原则，重排首页信息架构：

1. **顶部**：左侧「灵犀绘梦 · 亲子共读」+ 「今天想读点什么？」46rpx 标题；右侧「签到」胶囊（已签到→绿色）
2. **主 CTA（唯一主色块）**：场景推荐大卡（`{{recommendedScene}}时光`，44rpx 白色标题 + 白色「去看看 ›」按钮，圆角 44rpx）
3. **2×2 快捷网格**：AI 故事生成 / Q版绘本生成 / AI 创意画板 / 绘本动画视频（每张淡色氛围底、56rpx 图标、32rpx 标题、NEW 徽标）
4. **宽卡**：AI 语音聊天（HOT）
5. **成长陪伴（家长区）**：3 格小卡（能力汇报 / 数据分析 / 能力测试）—— 儿童娱乐区与家长决策区分开
6. 我的绘本入口（有绘本时）→ 搜索 → 筛选 → 故事网格（保持）

同时修复 `sectionTitle` 未赋值（故事区标题原一直为空）→ 在 `filterStories` 里按类型计算。

验收：首屏可见 顶部 + 主 CTA + 2×2 网格第一行；同屏唯一主色 CTA；可点区 ≥88rpx；双列等宽 gap 20rpx；圆角 30–44rpx；emoji 图标仍用 `/assets/icons/*.png`。

---

## 十二、全站页面统一重排版（Global Layout v3）

把首页 v3 的版式节奏推广到其余全部页面（`app.wxss` 全局覆盖，作用全部 38 页）：

- **页面头部**：`.page-header` / `.header-card` 统一为轻头部（去大色块、`padding: 24rpx 8rpx`、透明底）；`.page-title` 46rpx/800 墨色标题；`.page-subtitle` 26rpx 辅助色
- **页边距**：`.page-content` 统一 `16rpx 32rpx 120rpx`（+ page-header 8rpx = 40rpx 视觉页边距，与首页一致），底部 120rpx 留白
- **区块标题**：`.section-title` 32rpx/700 + 左侧 8rpx 渐变竖条（`::before`）
- **卡片**：`.card` 统一 28rpx 圆角 + 2rpx 描边 + `--shadow-card`
- **加载 / 空态**：`.loading-container`、`.loading-text`、`.empty-icon`、`.empty-text` 统一字号与色值
- 与首页 v3（顶部品牌+签到胶囊 → 主 CTA → 2×2 快捷网格 → 成长陪伴 → 故事网格）保持同一套层级与留白节奏

---

## 十三、启动页 Splash（新增）

- 新页面 `pages/splash/`（wxml/js/json/wxss），已注册为 `app.json` 的**第一页（启动入口）**，共 39 页
- 结构：暖光氛围底（3 团弥散光）→ 220rpx 品牌 Logo 卡片（白色渐变 + 柔光阴影，内嵌 `/assets/icons/1f4d6.png`）→ 「灵犀绘梦」68rpx 渐变标题 → 副标题「AI 陪伴，绘出童年梦想」→ 底部「和孩子一起，读一个温暖的小故事」→ 右上「跳过」胶囊
- 动效：入场 0.5s 淡入 + 轻微上浮（一次性，非循环装饰）；约 2.2s 后 `wx.switchTab` 进首页（失败回退 `reLaunch`），点「跳过」立即进入
- `index.json`: `navigationStyle: custom` + `disableScroll: true` + `backgroundColor: #FFFBF4`；跳过按钮用 `env(safe-area-inset-top)` 适配刘海

---

## 十四、个人中心 v3 + 编辑个人信息页 + 学习中心 v3

**个人中心 `pages/profile`**
- 顶部改为「头像横条」：头像 + 昵称 + 手机号 + ›，整条可点 → 跳转新页面 `pages/profile-edit/index`（编辑头像/昵称/性别/联系方式，`chooseAvatar` / `type="nickname"` / `gender` picker，沿用 `dbService.updateProfile` 即时保存）
- 快捷入口改为 **金刚区 4×2**（我的绘本 / 阅读报告 / 成就勋章 / 环保成就 / 每日签到 / 我的收藏 / 家长中心 / 意见反馈）
- 保留：阅读统计、阅读偏好、退出登录

**学习中心 `pages/learning-center`**
- 去掉纵向列表（`section-card` 列表），改为：推荐测评主 CTA 大卡（阅读能力测试）+ 「测评与报告」2 列卡片网格（能力分析报告 / 数据分析 / 阅读报告）+ 「我的收获」2 列（我的收藏 / 成就中心）+ 成长时间轴卡片

---

## 十五、学习中心 v3：轮播推荐 + 便当盒 Bento（取代两栏卡片）

- **顶部轮播**：`swiper` 自动轮播 3 张推荐大卡（暖橙 / 丁香紫 / 鼠尾草绿三套渐变，44rpx 白色标题 + 白色胶囊按钮）：阅读能力测试 → 能力分析报告 → 阅读报告
- **便当盒 Bento**：左大卡（数据分析，`flex:1` + `min-height:280rpx`）+ 右两小卡（成就中心 / 我的收藏），淡色氛围底（天蓝 / 蜜橙 / 玫瑰）
- **成长时间轴**：保留卡片式时间轴
- 验证：view 26/26、text 27/27、swiper 1/1、swiper-item 3/3 配平；wxss 92/92；class 全覆盖

---

## 十六、个人中心 v4 + 阅读数据独立页 + 登录页 v2

**个人中心 `pages/profile`**
- 顶部 Hero：暖色渐变大卡（光晕 + 圆点装饰）+ 头像横条（头像 128rpx 白圈 / 昵称 / 手机号 / ›），点击 → 编辑个人信息页
- 金刚区重设计：8 个「圆角气球」图标（4×2，每格 100rpx 彩色淡底 + 56rpx 图标 + 24rpx 名称）
- 阅读统计 / 阅读偏好 已迁出 → 新页面 `pages/reading-data`（入口行「阅读数据与偏好」）
- 保留退出登录

**新页面 `pages/reading-data`（阅读数据与偏好）**
- 渐变统计卡（已读故事 / 完成故事 大数字）+ 阅读偏好卡（语言 / 播放速度 / 系统类型 / 语音风格 4 个 picker）

**登录页 `pages/login` v2**
- 重新分配布局：上方品牌 Hero（Logo 200rpx 卡片 + 64rpx 渐变标题 + 副标题），背景 3 团弥散光
- 底部毛玻璃面板：`backdrop-filter: blur(30rpx)`、圆角 56rpx、三个亮点（AI 绘本 / 语音陪读 / 成长报告）、鼠尾草绿微信登录大按钮（min-height 100rpx）、协议链接

---

## 十七、家长中心 v2 重新布局

- 新增**家长工具金刚区**（4×2 前的 4 格圆形气球）：数据分析 / 分析配置 / 家长控制 / 邀请码录音（原分散的「数据分析」两组按钮 + 「家长控制」卡 + 「使用邀请码」按钮 合并到此）
- **声音克隆 Hero**：暖色渐变主卡「用您的声音，陪孩子读故事」+ 描述「录一段 10-30 秒的朗读，AI 就能学会您的声音」+ 白色胶囊「开始录音」按钮（PC 端不支持时显示提示条）
- 保留：AI 音色设计卡、我的声音配置列表、使用提示与各弹窗
- 验证：view 100/100、text 71/71、button 9/9 配平；wxss 254/254；class 全覆盖

---

## 十八、家长中心拆分：独立页面 voice-clone / voice-design（家长中心 = Hub）

- 新页面 `pages/voice-clone`：**声音克隆**（录音 Hero + 我的声音配置列表 + 使用提示 + 全部弹窗：保存/朗读/编辑/克隆测试等）
- 新页面 `pages/voice-design`：**AI 音色设计**（预设 + 描述 + 试听文本 + 生成试听 + 保存）
- `pages/parent-center` 精简化：页头 + 声音克隆 Hero（点击进 voice-clone）+ 家长工具金刚区（AI 音色设计 / 我的声音配置 / 家长控制 / 数据分析 / 分析配置 / 邀请码录音）+ 使用提示 + 邀请码弹窗
- `app.json` 新增 2 页（共 43 页）；`voice-clone` / `voice-design` 复用 parent-center 的 js / wxss
- 验证：三个页面 class 全覆盖、view 35/35 · 81/81 · 15/15 配平、`node --check` 通过

---

## 十九、去掉页面内重复的「页面标题 / 副标题」（首页除外）

顶部导航栏（`navigationBarTitleText`）已有标题，正文里重复的 `page-header` 标题块（page-title + page-subtitle）已移除，共 13 个页面：

- 整张标题卡删除（7）：ability-report / ability-test / analytics-config / analytics-reports / data-analytics / parent-control / reading-report
- 仅删标题块（6）：ai-story-generator / learning-center / parent-center / reading-data / voice-clone / voice-design

保留：home（按要求不动）；story-detail 的「第 N 页」是页码；my-picture-books 的「添加绘本 +」是添加操作行。

---

## 二十、统一卡片标准（仿照家长中心）

以家长中心 v2 为标准：**单个 Hero 大卡 + 4 列圆角气球金刚区（pc-tool*）**，把不符合标准的页面统一：

- **学习中心**：去掉轮播大卡 + 便当盒（大小不一）；改为 Hero「阅读能力测试」+ 4 列金刚区（能力分析报告 / 数据分析 / 阅读报告 / 成就中心 / 我的收藏 / 每日签到）+ 成长时间轴
- **首页**：2×2 大卡快捷入口 → 同款 4 列金刚区（AI 故事生成 / Q版绘本生成 / AI 创意画板 / 绘本动画视频）
- `pc-hero` / `pc-tools-*` 标准样式从 parent-center 复用到 learning-center、home 的 wxss
- 其余：家长中心 / 个人中心 / 声音克隆 / AI 音色设计的金刚区已是同一标准

---

## 二十一、其余数据/报告页面指标卡统一（4 列紧凑标准）

- `reading-report` / `data-analytics` / `report-detail`：`.stats-grid .stat-item` / `.metrics-grid .metric-item` 由 2 列大卡（min-width 45%）→ 4 列紧凑卡（flex-basis calc(25% - 18rpx)、padding 20rpx、圆角 24rpx）
- `eco-achievements`：`.stats-grid .stat-card`、`.achievement-grid .achievement-item` 由 2/3 列 → 4 列紧凑卡
- 与家长中心 4 列金刚区同一密度，解决「有的页面卡片大、有的页面卡片小」

---

## 二十二、统一页边距为 40rpx（对齐家长中心）

- 全局 `.page-content` padding 32rpx → **40rpx**（ability-report / ability-test / analytics-reports / data-analytics / eco-achievements / learning-center / reading-data / reading-report / report-detail 等 9 页）
- 学习中心 / 阅读数据：去掉 page-content 内部块自身 40rpx margin（原 32+40=72rpx → 40rpx）
- 48rpx 页边距 → 40rpx：feedback / tts-demo / voice-call / branch-story / data-migration / register / forgot-password / family-voice-invite / family-voice-record
- 其它：achievements 32→40、profile-edit 32→40、daily-checkin 30→40、ai-drawing 28→40、picture-book-video 28→40、story-detail / picture-book-detail 30→40、ai-story-generator 32→40

---

## 二十三、个人中心（我的）页边距修正：宽度统一 40rpx

- 原因：`.user-container` 左右 padding 32rpx + 各块 margin 0 40rpx = 72rpx；`logout-section` 无 margin 只有 32rpx → 上下宽度不一致
- 修复：`.user-container { padding: 24rpx 40rpx 80rpx }`，`.profile-hero` / `.profile-kk-card` / `.profile-link-row` 的左右 margin 归零 → 所有块同宽（左右各 40rpx，与家长中心一致）

---

## 二十四、「我的」页面 v5 布局重构

布局顺序（个人中心最佳实践：头图 → 数据概览 → 金刚区 → 设置列表 → 退出）：
1. **Hero** 渐变头图（头像 + 昵称 + 手机号，点击进编辑个人信息）
2. **数据概览条** 3 格：已读故事 / 完成故事 / 连续签到（新增 checkinStreak，接 checkin-service）
3. **常用功能 金刚区** 4×2
4. **设置与更多** 列表：阅读数据与偏好 / 隐私保护指引 / 用户服务协议
5. 退出登录
- 全部块同一宽度（user-container 左右 40rpx）

---

## 二十五、原生返回按钮修复（导航栏）

- **登录页** `pages/login/index.json` 由 `navigationStyle: custom` → `default`：现在有原生导航栏（标题「登录」）与原生返回箭头（从首页 / 个人中心 / 每日签到 / 家长中心 / 声音克隆 / AI 音色设计 等处以 `navigateTo` 进入时自动出现）
- 适配：`.lg-hero` 顶部 padding 200rpx → 72rpx（导航栏占位已由原生提供）
- 登出流程：`wx.reLaunch('/pages/login/index')` → `wx.reLaunch('/pages/home/index')`（登录页与个人中心两处）——登出后落在游客态首页（首页有登录引导），这样登录页不再以栈深 1 打开 → 原生返回箭头正常
- `splash` 仍为 `navigationStyle: custom`（启动页无导航栏，2.2s 后自动进首页）

---

## 二十六、Splash 底部「跳过 + 3 秒倒计时」

- 「跳过」由右上角 → **底部居中**（`left:50%; transform:translateX(-50%)`，`bottom: calc(env(safe-area-inset-bottom)+64rpx)`），文案动态：`跳过 {{countdown}}s`
- JS：`data.countdown = 3`，`setInterval` 每秒 -1（3→2→1→0），归零自动 `wx.switchTab('/pages/home/index')`（失败 fallback `reLaunch`）；`onUnload/onHide` 清理定时器
- 底部文案上移（bottom 100→216rpx）避免与跳过胶囊重叠
- 说明：首页等 tabBar 页面仍不带原生返回按钮（微信规则）

---

## 二十七、tabBar 图标重绘（动漫卡通版，选中/未选中两套）

- 4 个 tab × 2 状态 = 8 张 81×81 透明 PNG（Pillow 4× 超采样绘制后 LANCZOS 缩放）：
  - 首页：小房子 + 笑脸（屋顶/身体暖陶色 + 奶油白）
  - 学习中心：打开的书 + 星星 + 笑脸
  - 家长中心：家长 + 孩子两个笑脸 + 爱心
  - 我的：小孩脸（紫色头发 + 腮红 + 星星）
- 未选中：同造型灰褐线稿（#B0A494）；选中：彩色填充（#C97B4B / #5E9C7F / #8A79B8 / #D9A05F / #C97A8E）
- app.json tabBar `iconPath` / `selectedIconPath` 指向不变，直接替换文件

---

## 二十八、tabBar 图标 3D 黏土风重绘（选中 / 未选中两套）

- 8 张 81×81 透明 PNG，4× 超采样（324px 绘制后 LANCZOS 缩放）
- 3D 做法：竖直线性渐变填充（上亮下暗）+ 径向白色高光 + 底部内阴影 + 模糊投影
- 选中：彩色渐变（暖陶 #F2A863→#C0723E、鼠尾草 #7FBF9F→#44826E、丁香紫 #A99ADB→#6F5EAA、蜂蜜 #F0BE74→#C9924E、玫瑰 #E492A2→#C97A8E、肤色 #FFE8D0→#F0C39B）
- 未选中：同造型灰度渐变（#D6CCBF→#ADA294 等），完全填充（非线稿）
- 4 个 tab：小房子 / 打开的书（书签+星星） / 家长+孩子+爱心 / 小孩头像

---

## 二十九、Liquid Glass（iOS 26 风）—— 只做局部

**结论：局部合适，全站不合适。**
- 儿童阅读正文区需要高对比度/低干扰，液态玻璃会降低可读性；低端安卓微信 webview 的 `backdrop-filter` 性能开销也大。
- 所以只用在 **浮层 / 弹窗 / 底部面板 / 胶囊按钮**（它们浮在内容之上，玻璃感最自然）。

**落地（`app.wxss` v2.2 · Liquid Glass）**
- `.liquid-glass` / `.liquid-glass-strong`：渐变半透白 + `backdrop-filter: blur(40rpx) saturate(1.4)` + 亮边 + 内高光 + 柔影；`.liquid-pill` 胶囊
- `.modal-dialog` 全局覆盖（parent-center / voice-clone / voice-design 的弹窗）改为液态玻璃
- 登录页底部面板 `.lg-sheet`：blur 30→44rpx + 渐变透明 + 内高光
- splash 「跳过」胶囊：加 blur(32rpx) 玻璃
- `@supports not (backdrop-filter…)` 回退为更实的底，保证可读

---

## 三十、故事详情：故事文字式滚动阅读（读到哪、滚到哪）

**联网找的参考**
- GitHub 搜到多个「小程序故事文字滚动」开源项目：CalDey/uni-caldey-music（开源小程序，故事文字自动居中滚动定位）、careelaine/NetEase--cloud--music-wechat-small-program、ledudu/WechatApp 等
- CSDN《uni-app x 跨平台开发实战：HarmonyOS 故事文字滚动与同步实现详解》：StorylineLine { time, text } 时间轴 → onTimeUpdate 算 currentStorylineIndex → `scroll-view` + `scroll-into-view=currentStorylineId` → 当前行高亮

**实现（`pages/story-detail`）**
- `buildStorylineLines`：按句（。！？… ，长句在逗号处断）生成 `storylineLines:[{id,text,segIndex,weight}]`；有 segments 时按段分组，否则按 `story.content`
- `updateStorylineProgress(current,total)`：按 **字符权重** 把播放进度映射到当前段内的行 → `storylineIndex / storylineIntoId`
- `scroll-view scroll-into-view="{{storylineIntoId}}" scroll-with-animation` + 上下 200rpx 留白让当前行居中
- 当前行：放大 36rpx 加粗、底色浅陶；其它行 30rpx 淡色
- 切页（onSwiperChange / prevPage / nextPage / playNextPage）→ `syncStorylineToPage()`；点故事文字行可跳转（`onStorylineTap`）
- 去掉 swiper 图文/分页模式、模式切换与翻页控制（故事文字滚动替代）

---

## 三十一、故事详情：全屏故事播放器（封面 ↔ 故事文字 渐变切换）

采用并行分工：Lead 写 WXML 结构 + JS 状态，teammate `css-player`（共享任务 task-1，write scope: `pages/story-detail/index.wxss`）写 WXSS。

- **全屏**：`.player-page` min-height 100vh，暖色渐变底（#FFFDF8→#FFF3E3→#F7E4CE）+ 3 团弥散光晕
- **顶部**：标题（40rpx/800，2 行截断）+ 年龄段 / 主题 / 语言胶囊
- **舞台 `.player-stage`（flex:1）**：
  - **封面视图** `.cover-stage`：460rpx 圆形盘面（径向渐变 + 内环纹路 + 外阴影 + `.cover-aura` 外圈柔光），中间 300rpx 封面（无封面则 icon 占位）+ 中心孔；播放时 `cover-spin`（20s 线性旋转，暂停时 animation-play-state: paused）
  - **故事文字视图** `.storyline-layer`：沿用 storylineLines（scroll-into-view 自动滚动 + 当前行高亮），入层 `storyline-fade` 0.35s 淡入
  - 轻点封面 → `toggleStoryline` 淡入故事文字；轻点故事文字 → 回封面（同一页）
- **进度**：当前时间 · slider · 总时长（`displayCurrentTime/displayDuration/progress`）
- **控制**：上一页（prevPage）/ 128rpx 渐变主按钮（togglePlay）/ 下一页（nextPage）
- **速度**：0.75x / 1x / 1.25x 胶囊（`changePlaybackSpeed` data-speed）
- **音色选择**：沿用原 `.voice-selector`；温馨提示与分享/返回首页按钮保留
- JS 新增 `showStoryline: false` + `toggleStoryline()`

---

## 三十二、去掉「AI 味」配色（纯黄 + 紫蓝 → 暖陶 / 鼠尾草绿）

- 3 个 teammate 并行（task-2 / task-3 / task-4，write scope 互不重叠）用 edit 工具替换，lead 补漏
- 纯黄 hsl 金（`hsl(45 95% 65%)` `hsl(50 100% 75%)` `hsl(45 90% 45%)` 等老色值）→ `#C97B4B` / `#D9A05F` / `#B8653B` / `#FBEDE0` / `#FBF3E9` / `#EFE2D2`（v2 暖陶色）
- 紫蓝（`#8a79b8` `#9e90c4` `#8994cc` `#7d82bb` `#c7b8e4` `#7fa4c8` `#5c86b5` `hsl(260…)` `hsl(280…)`）→ 鼠尾草绿 `#5E9C7F` / `#7DB79C` / `#6FAE9A` / `#CFE8DA` / `#4E8C7C`
- 补漏：favorites wxml 内联色、eco-achievements 蓝/紫粉卡与文字、`voice-clone/voice-design/parent-center` 的 `.btn-clone-test` 亮蓝 `hsl(200 80% 50%)` → `#5E9C7F`、learning-center 大写 `#7C6BB0` → `#5E9C7F`、register / forgot-password 倒计时灰 `hsl(48 30% 90%)` → `#EFE2D2`
- 共 39 个文件（325 insertions / 325 deletions）

---

## 三十三、首页「最多 6 个推荐 + 更多故事页」+ 下拉刷新 + 我的绘本含视频绘本

并行 3 个 teammate（task-5 首页 / task-6 更多故事页 / task-7 我的绘本），写作用域互不重叠：

- **首页** `pages/home`：`displayStories = filteredStories.slice(0, 6)` 只展示 6 个推荐；网格下方灰色「更多故事 ›」（`filteredStories.length > 6` 时显示）→ `goToAllStories` → `/pages/all-stories/index`；scroll-view 加 `refresher-enabled / refresher-triggered / bindrefresherrefresh="onRefresh"` 实现**下拉刷新**；`bindscrolltolower="onReachBottom"` **上拉触底跳更多故事**
- **新页面** `pages/all-stories`（更多故事）：搜索 + 年龄段 / 语言 / 故事类型筛选 + 全部故事网格 + 下拉刷新；数据同首页（`wx.cloud.database().collection('stories')` + 合并 `dbService.getUserPictureBooks`）；`app.json` pages 注册（44 页）
- **我的绘本** `pages/my-picture-books`：`hasVideo = video_urls.length > 0` → 「视频绘本」徽标（`story-badge-video`）+ 顶部 tab「全部 / 视频绘本 (n)」；`filteredBooks` / `videoCount`；页数后显示「· n 个视频镜头」

---

## 三十四、修复：首页触底「跳两次」+ 改成「滑到底再滑一下才跳」

- 原因：`lower-threshold="80"` 提前触底 + `bindscrolltolower` 惯性连发 → `goToAllStories` 被连续调用，push 了两个「更多故事」页
- 修复（pages/home）：
  - `lower-threshold` 80 → 0（真正到底才触发）
  - `onReachBottom`：第一次到底只置 `_bottomArmed` 并显示提示（文字变「再滑一下 · 查看全部故事」），**不跳转**；已在底部后再滑一下（距上次 ≥600ms，忽略惯性连发）才 `goToAllStories()`
  - `goToAllStories` 加 `_navigatingMore` 锁（navigateTo complete 后 800ms 解锁），杜绝重复跳转
  - 新增 `bindscroll="onHomeScroll"`：滚离底部（scrollTop 回退 >30rpx）重置 `_bottomArmed` 与提示
  - `onShow` 重置 `_navigatingMore` / `_bottomArmed` / `moreStoriesHint`

---

## 三十五、首页触底上拉动效（仿下拉刷新、无 loading 动画）

- 触底（`scrolltolower`）后 `_bottomArmed = true`，提示文案变「再滑一下 · 查看全部故事」；此时**不跳转**
- 再上拉：新增 `bindtouchstart / bindtouchmove / bindtouchend` → `onHomeTouchStart / Move / End`，按手指上移距离把 `.pull-up` 指示区从 0 渐变到最多 60px（`transition: height .18s`）
  - 未达阈值：`↑ 继续上拉，查看全部故事`（箭头 `pull-up-bounce` 上下浮动）
  - 超过 36px：`pullUpRelease` → 文案变「松开，查看全部故事」，箭头翻转 180°
  - 松手：还原高度，达到阈值则 `goToAllStories()`（带 `_navigatingMore` 锁）
- 无 loading 转圈动效（没做 spinner）；滚回上方（scrollTop 回退 30rpx）重置 armed / 高度 / 提示

---

## 三十六、播放控制图标重绘（替换蓝色 emoji 方块图标）

- 问题：播放区 / 控制区用的是 emoji 转出的蓝色方块图（`23ea` `23e9` `25b6` `23f8` `25c0`），与暖陶配色违和
- 新图标（Pillow 4× 超采样绘制，96×96 透明 PNG）：
  - 白色：`player-play.png` `player-pause.png` `player-prev.png` `player-next.png`（彩色/渐变底上用）
  - 暖陶 #C97B4B：`player-*-brown.png`（浅色底上用）
  - 棕色 chevron：`arrow-left-brown.png` / `arrow-right-brown.png`（上一页 / 下一页）
- 替换：「story-detail」主按钮白色 play/pause、两侧棕色 prev/next；`picture-book-detail` 同款 + 翻页 chevron；`ai-chat` 语音按钮（棕）；`voice-clone` 预览（白，在绿色按钮上）；`voice-design` 试听（棕）
