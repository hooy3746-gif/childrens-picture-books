# 微信一键登录云函数部署指南

## 📋 概述

本指南帮助你将微信登录云函数部署到微信云开发环境，实现微信一键登录功能。

## 🔧 环境要求

- 微信开发者工具
- 小程序 AppID: `wxb7054504623a0b87`
- 已开通微信云开发

## 📁 项目结构

```
cloud-functions/
├── wechat-login/          # 微信登录云函数
│   ├── index.js          # 云函数入口文件
│   ├── package.json      # 依赖配置
│   └── config.json       # 云函数配置
└── import-data/          # 数据导入云函数
```

## 🚀 部署步骤

### 步骤 1: 安装云函数依赖

```bash
cd E:\weapp\app-7r1nsdhlyw3l\cloud-functions\wechat-login
npm install
```

### 步骤 2: 在微信开发者工具中上传云函数

1. **打开微信开发者工具**
   - 项目路径：`E:\weapp\app-7r1nsdhlyw3l`

2. **切换到云开发面板**
   - 点击工具栏的"云开发"按钮
   - 如果没有开通，点击"开通云开发"

3. **上传云函数**
   - 在云开发控制台，点击"云函数"
   - 右键点击 `cloud-functions/wechat-login` 目录
   - 选择"上传并部署：云端安装依赖"
   - 等待上传完成（约 30 秒）

4. **验证部署**
   - 在云开发控制台的"云函数"页面查看
   - 确认状态为"部署成功"
   - 函数名称：`wechat-login`

### 步骤 3: 配置数据库权限

1. **进入云开发控制台**
   - 选择"数据库"

2. **创建 profiles 集合**
   - 点击"添加集合"
   - 集合名称：`profiles`
   - 权限设置：选择"所有用户可读写"

3. **设置权限**
   ```json
   {
     "read": "true",
     "write": "true"
   }
   ```

### 步骤 4: 测试云函数

1. **在云开发控制台测试**
   - 选择"云函数" → `wechat-login`
   - 点击"测试"标签
   - 输入测试参数：
   ```json
   {
     "code": "test_code",
     "userInfo": {
       "nickName": "测试用户",
       "avatarUrl": "https://example.com/avatar.png"
     }
   }
   ```
   - 点击"运行测试"

2. **查看测试结果**
   - 成功应返回：
   ```json
   {
     "success": true,
     "data": {
       "userId": "wx_xxx",
       "openId": "xxx",
       "isNewUser": true,
       "userInfo": {
         "nickname": "测试用户",
         "avatarUrl": "https://example.com/avatar.png"
       }
     }
   }
   ```

### 步骤 5: 更新小程序代码

1. **重新编译小程序**
   ```bash
   cd E:\weapp\app-7r1nsdhlyw3l
   npm run dev:weapp
   ```

2. **在微信开发者工具中查看**
   - 确认代码已更新
   - 检查登录页面

### 步骤 6: 测试登录功能

1. **在微信开发者工具中**
   - 打开登录页面
   - 点击"微信一键登录"按钮

2. **查看日志**
   - 打开调试控制台
   - 查看日志输出

3. **预期流程**
   ```
   🔐 开始微信登录流程...
   ✅ 获取到 code: 071xxx...
   ✅ 获取到用户信息：张三
   📞 调用后端登录接口...
   ✅ 登录成功！
   ```

## 🔍 调试指南

### 查看云函数日志

1. 进入云开发控制台
2. 选择"云函数" → `wechat-login`
3. 点击"日志"标签
4. 查看执行日志

### 常见问题

#### 1. 云函数上传失败

**错误信息：**
```
Error: 上传失败，请检查网络
```

**解决方案：**
- 检查网络连接
- 确认已开通云开发
- 重新安装依赖：`rm -rf node_modules && npm install`

#### 2. 获取 code 失败

**错误信息：**
```
获取微信登录凭证失败
```

**解决方案：**
- 确认在小程序环境中运行
- 检查 `Taro.login()` 调用
- 查看微信开发者工具控制台

#### 3. openId 获取失败

**错误信息：**
```
微信 API 错误：invalid code (code: 40029)
```

**解决方案：**
- code 只能使用一次，不能重复测试
- 重新调用 `Taro.login()` 获取新 code
- 检查 AppID 和 AppSecret 是否正确

#### 4. 数据库权限错误

**错误信息：**
```
Error: 没有权限操作集合
```

**解决方案：**
- 在云开发控制台设置数据库权限
- 确保集合存在
- 检查权限设置

## 📊 登录流程说明

### 完整流程

```
用户点击登录
    ↓
调用 Taro.login() 获取 code
    ↓
获取用户信息（可选）
    ↓
调用云函数 wechat-login
    ↓
云函数调用微信 API 获取 openId
    ↓
查询/创建用户资料
    ↓
生成登录令牌
    ↓
返回登录结果
    ↓
前端保存登录状态
    ↓
跳转到首页
```

### 数据结构

**profiles 集合：**
```javascript
{
  _id: "自动生成",
  id: "wx_openid_xxx",
  wechat_openid: "oxxxx_xxx",
  nickname: "张三",
  avatar_url: "https://...",
  gender: "male",
  created_at: Date,
  updated_at: Date
}
```

## 🔐 安全建议

### 1. AppSecret 保护

- ✅ 已实现在云函数中（安全）
- ❌ 不要在前端代码中暴露

### 2. 数据库权限

- 设置合适的读写权限
- 使用 RLS（行级安全）
- 验证用户身份

### 3. 登录态管理

- 使用云开发自动管理登录态
- 定期检查登录态有效性
- 实现自动刷新机制

## 📝 检查清单

### 部署前
- [ ] 小程序 AppID 正确
- [ ] AppSecret 正确
- [ ] 云开发已开通
- [ ] 云函数代码完整

### 部署中
- [ ] 依赖安装成功
- [ ] 云函数上传成功
- [ ] 数据库集合创建
- [ ] 权限设置正确

### 部署后
- [ ] 云函数测试通过
- [ ] 登录功能正常
- [ ] 用户资料创建成功
- [ ] 日志无错误

## 🆘 技术支持

### 文档资源
- [微信云开发文档](https://developers.weixin.qq.com/miniprogram/dev/wxcloud/basis/getting-started.html)
- [微信登录文档](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/login.html)
- [云函数开发指南](https://developers.weixin.qq.com/miniprogram/dev/wxcloud/guide/functions.html)

### 配置信息
- 小程序 AppID: `wxb7054504623a0b87`
- 云函数名称：`wechat-login`
- 数据库集合：`profiles`

---

**最后更新**: 2025 年
**版本**: 1.0
