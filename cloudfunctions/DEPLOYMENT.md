# 云函数部署指南

## 环境配置

### 1. 确认云环境 ID

在 `.env` 文件中配置云环境 ID：

```env
# 微信云开发配置
TARO_APP_WECHAT_CLOUD_ENV=cloud1-3gv21797b2b7b6b2
```

**重要：** 请将 `cloud1-3gv21797b2b7b6b2` 替换为你自己的云环境 ID。

### 2. 获取云环境 ID 的方法

1. 打开微信开发者工具
2. 点击工具栏中的「云开发」按钮
3. 在云开发控制台中，可以看到环境 ID（格式类似：`cloud1-xxx` 或自定义名称）
4. 复制环境 ID 到 `.env` 文件中

## 云函数部署步骤

### 方法一：使用微信开发者工具（推荐）

1. **打开微信开发者工具**
   - 打开项目 `e:\weapp\app-7r1nsdhlyw3l`

2. **进入云开发控制台**
   - 点击工具栏中的「云开发」按钮
   - 选择正确的云环境

3. **创建云函数**
   - 在云开发控制台左侧菜单选择「云函数」
   - 点击「添加云函数」
   - 选择本地文件夹：`cloud-functions/wechat-login`
   - 确认环境 ID 正确

4. **上传云函数**
   - 右键点击 `cloud-functions/wechat-login` 文件夹
   - 选择「上传并部署：云端安装依赖」
   - 等待上传完成

5. **验证部署**
   - 在云开发控制台查看云函数列表
   - 确认 `wechat-login` 云函数状态为「部署成功」

### 方法二：使用命令行工具

```bash
# 安装微信云开发 CLI 工具
npm install -g @cloudbase/cli

# 登录
tcb login

# 上传云函数
tcb function deploy wechat-login --env YOUR_ENV_ID --force
```

将 `YOUR_ENV_ID` 替换为你的云环境 ID。

## 验证云函数

### 1. 测试云函数

在微信开发者工具控制台中执行：

```javascript
// 测试云函数调用
wx.cloud.callFunction({
  name: 'wechat-login',
  data: {
    test: true
  },
  success: res => {
    console.log('云函数调用成功:', res)
  },
  fail: err => {
    console.error('云函数调用失败:', err)
  }
})
```

### 2. 检查云函数日志

- 在云开发控制台选择「云函数」
- 点击 `wechat-login` 云函数
- 选择「日志」标签页
- 查看函数执行日志

## 常见问题

### 错误：INVALID_ENV

**原因：** 云函数调用时未指定环境 ID 或环境 ID 不正确

**解决方案：**
1. 检查 `.env` 文件中的 `TARO_APP_WECHAT_CLOUD_ENV` 配置
2. 确保云函数已部署到正确的环境
3. 在代码中明确指定 `env` 参数：
   ```javascript
   wx.cloud.callFunction({
     name: 'wechat-login',
     env: 'your-env-id', // 明确指定环境 ID
     data: {...}
   })
   ```

### 错误：云函数未找到

**原因：** 云函数未部署或部署到错误的环境

**解决方案：**
1. 确认云函数已上传
2. 检查当前使用的云环境是否正确
3. 重新上传云函数

### 错误：云函数执行超时

**原因：** 网络问题或函数执行时间过长

**解决方案：**
1. 检查云函数日志
2. 增加超时时间（在 `config.json` 中修改 `timeout`）
3. 优化云函数代码

## 环境管理

### 开发环境 vs 生产环境

建议为开发和生产环境分别创建云环境：

- **开发环境：** 用于测试和调试
- **生产环境：** 用于正式上线

在 `.env` 文件中切换：

```env
# 开发环境
TARO_APP_WECHAT_CLOUD_ENV=cloud1-dev-xxx

# 生产环境（注释掉开发环境，取消注释生产环境）
# TARO_APP_WECHAT_CLOUD_ENV=cloud1-prod-xxx
```

## 安全建议

1. **不要在代码中硬编码 AppSecret**
   - 使用云函数的环境变量存储敏感信息
   - 在 `config.json` 中配置 `envVariables`

2. **设置云函数权限**
   - 在云开发控制台设置访问权限
   - 只允许授权用户调用

3. **定期更新依赖**
   - 运行 `npm update` 更新云函数依赖
   - 重新上传云函数

## 参考资料

- [微信云开发文档](https://developers.weixin.qq.com/miniprogram/dev/wxcloud/basis/getting-started.html)
- [云函数最佳实践](https://developers.weixin.qq.com/miniprogram/dev/wxcloud/guide/functions.html)
- [错误码查询](https://docs.cloudbase.net/error-code/basic/INVALID_ENV)
