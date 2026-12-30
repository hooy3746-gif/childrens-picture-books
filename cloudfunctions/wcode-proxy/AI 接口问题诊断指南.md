# AI 接口问题诊断指南

## 当前问题分析

从日志可以看到：
1. ✅ 数据库保存成功 (`success: true`)
2. ❌ AI 接口调用失败（使用模拟回复）
3. ⚠️ 没有看到具体的错误信息

## 已完成的修复

✅ 已在 `wcode-proxy` 云函数添加详细的错误日志
✅ 已在 `handleStreamChat` 函数添加 try-catch 错误处理
✅ 已在 `ai-conversation-db` 添加集合自动创建

## 立即执行步骤

### 步骤 1: 部署修复后的云函数

1. **部署 ai-conversation-db**
   - 右键点击 `cloudfunctions/ai-conversation-db`
   - 选择 **"上传并部署：云端安装依赖"**

2. **部署 wcode-proxy**
   - 右键点击 `cloudfunctions/wcode-proxy`
   - 选择 **"上传并部署：云端安装依赖"**

### 步骤 2: 测试并查看详细错误

1. 打开小程序 AI 聊天页面
2. 发送一条消息
3. 查看控制台，现在应该能看到详细的错误信息：
   ```
   [StreamChat] 开始处理请求：{...}
   [StreamChat] 调用 AI 接口，消息总数：X
   [StreamChat] AI 接口调用成功/失败：...
   ```

### 步骤 3: 根据错误信息诊断

#### 情况 A: 看到 "AI 接口调用成功"
- ✅ 说明 API 正常
- ❌ 但前端还在用模拟回复
- **解决**: 检查前端 `ai-chat/index.js` 的 `callStreamAI` 函数

#### 情况 B: 看到 "AI 接口调用失败" + 具体错误
根据错误类型解决：

**错误 1: "请求超时"**
```
原因：网络问题或 API 响应慢
解决：
1. 检查网络连接
2. 增加超时时间（已设置为 60 秒）
3. 检查 API 服务商状态
```

**错误 2: "认证失败" / "Invalid API Key"**
```
原因：API Key 无效或过期
解决：
1. 检查 wcode-proxy/config.json 是否配置了环境变量
2. 联系 API 服务商确认 Key 是否有效
3. 更新 API Key
```

**错误 3: "连接失败" / "ECONNREFUSED"**
```
原因：API 服务端无法访问
解决：
1. 检查 API 端点 URL 是否正确
2. 检查网络防火墙设置
3. 联系 API 服务商
```

**错误 4: "数据库操作失败"**
```
原因：集合不存在或权限不足
解决：
1. 已自动创建集合，应该不是问题
2. 检查云开发环境配置
```

### 步骤 4: 手动测试 API（可选）

在微信开发者工具的"云开发"控制台：

1. 进入"云函数"
2. 找到 `wcode-proxy`
3. 点击"测试"
4. 输入测试数据：
```json
{
  "action": "streamChat",
  "data": {
    "messages": [
      {"role": "user", "content": "你好"}
    ],
    "model": "doubao-seed-2.0-lite",
    "stream": true
  }
}
```
5. 运行测试，查看返回结果

## 可能的根本原因

### 原因 1: API Key 问题（最可能）
- API Key 可能已过期或无效
- 需要联系 wcode.net 确认

### 原因 2: 网络问题
- 云函数无法访问外部 API
- 需要检查云函数网络配置

### 原因 3: API 服务端问题
- wcode.net 的 API 服务可能暂时不可用
- 需要联系服务商

### 原因 4: 前端降级逻辑问题
- 即使后端返回成功，前端也可能因为其他原因使用模拟回复
- 检查前端代码逻辑

## 调试技巧

### 技巧 1: 添加更多日志
在 `ai-chat/index.js` 的 `callStreamAI` 函数中：
```javascript
wx.cloud.callFunction({
  name: 'wcode-proxy',
  data: {...}
}).then(function (res) {
  console.log('=== 云函数返回结果 ===', res)
  console.log('=== result ===', res.result)
  // ... 原有逻辑
})
```

### 技巧 2: 检查云函数日志
1. 微信开发者工具 → 云开发
2. 云函数 → wcode-proxy
3. 查看日志
4. 筛选错误日志

### 技巧 3: 使用网络面板
1. 微信开发者工具 → 调试器 → Network
2. 发送消息
3. 查看云函数调用的请求和响应

## 快速解决方案

### 方案 A: 更换 API 服务商（推荐）
如果当前 API 不可用，考虑：
1. 使用豆包 API（官方）
2. 使用其他 OpenAI 兼容 API
3. 使用腾讯混元大模型

### 方案 B: 临时使用模拟回复
如果 API 暂时无法修复：
1. 在前端添加提示："AI 服务暂时不可用，使用智能模拟回复"
2. 让用户知道当前状态
3. 继续优化模拟回复质量

### 方案 C: 降级到本地 AI
考虑使用：
1. 微信小程序原生 AI 能力
2. 本地规则引擎
3. 预定义的问答库

## 联系支持

如果以上方法都无法解决：

1. **微信云开发技术支持**
   - 文档：https://developers.weixin.qq.com/miniprogram/dev/wxcloud/basis/getting-started.html
   - 论坛：https://developers.weixin.qq.com/community/develop/mixflow

2. **wcode.net 技术支持**
   - 网站：https://wcode.net/doubao-llm-api
   - 联系管理员确认 API 状态

3. **项目问题反馈**
   - 提供完整的错误日志
   - 提供测试步骤
   - 提供预期和实际结果对比

---

**更新时间**: 2026-04-20  
**状态**: 等待部署后进一步诊断
