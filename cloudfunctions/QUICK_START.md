# 微信云开发快速导入指南

## 📋 准备工作

### 1. 开通微信云开发
1. 打开微信开发者工具
2. 导入项目：`e:\weapp\app-7r1nsdhlyw3l`
3. 点击工具栏的"云开发"按钮
4. 如果未开通，点击"开通云开发"
5. 创建环境，记录环境 ID（如：cloud1-xxxxxx）

### 2. 确认项目配置
检查 `.env` 文件中的配置是否正确：
```env
TARO_APP_USE_WECHAT_CLOUD=true
TARO_APP_WECHAT_CLOUD_ENV=cloud1-6g7jknu9ec703d2a
```

## 🚀 快速部署云函数

### 1. 部署登录云函数
1. 在微信开发者工具中，找到 `cloud-functions/wechat-login` 目录
2. 右键点击该目录
3. 选择"上传并部署：云端安装依赖"
4. 等待部署完成

### 2. 部署数据导入云函数
1. 在微信开发者工具中，找到 `cloud-functions/import-data` 目录
2. 右键点击该目录
3. 选择"上传并部署：云端安装依赖"
4. 等待部署完成

### 3. 部署数据库初始化云函数（可选）
1. 在微信开发者工具中，找到 `cloud-functions/init-database` 目录（如果存在）
2. 右键点击该目录
3. 选择"上传并部署：云端安装依赖"
4. 等待部署完成

## 📊 初始化数据库

### 方法一：使用数据导入云函数（推荐）

1. 打开云开发控制台
2. 进入"云函数"页面
3. 找到 `import-data` 云函数
4. 点击"测试"按钮
5. 输入测试参数：
```json
{
  "tableName": "stories",
  "dataFile": "stories-with-stable-images.json"
}
```
6. 点击"运行测试"

### 方法二：手动导入数据

1. 打开云开发控制台
2. 进入"数据库"页面
3. 点击"添加集合"，创建以下集合：
   - `users`
   - `stories`
   - `profiles`
   - `favorites`
   - `user_preferences`
   - `achievements`
   - `voice_profiles`
   - `voice_invitations`
   - `reading_reports`
   - `content_reports`
   - `analytics`
   - `eco_stats`
   - `eco_reading_stats`
   - `robot_commands`
   - `ability_reports`
   - `ai_generated_stories`

4. 对于 `stories` 集合，点击"导入"
5. 选择文件：`cloud-functions/import-data/stories-with-stable-images.json`
6. 选择导入模式："覆盖"或"追加"
7. 点击"确定"开始导入

### 方法三：运行初始化脚本

在微信开发者工具的云函数测试中运行 `init-wechat-cloud-database` 云函数（如果已部署）。

## 🔧 配置数据库权限

为每个集合设置合适的权限规则：

### stories 集合
- 所有用户可读
- 仅创建者可写

### users 集合
- 仅用户自己可读写

### favorites 集合
- 仅用户自己可读写

### profiles 集合
- 仅用户自己可读写

## ✅ 验证部署

### 1. 验证云函数
1. 打开云开发控制台
2. 进入"云函数"页面
3. 确认 `wechat-login` 和 `import-data` 状态为"部署成功"

### 2. 验证数据库
1. 打开云开发控制台
2. 进入"数据库"页面
3. 确认所有集合都已创建
4. 确认 `stories` 集合中有数据

### 3. 测试登录功能
1. 在小程序中尝试登录
2. 查看控制台日志，确认登录成功
3. 查看 `users` 集合中是否有新用户数据

## 📝 常见问题

### Q: 云函数部署失败怎么办？
A: 
1. 检查网络连接
2. 确认已开通云开发
3. 检查 `package.json` 格式是否正确
4. 重新安装依赖并再次上传

### Q: 数据库导入失败怎么办？
A:
1. 检查 JSON 文件格式是否正确
2. 确认集合已创建
3. 检查数据字段是否匹配

### Q: 图片还是显示 403 错误？
A:
1. 确认使用的是稳定的百度云 CDN 图片源
2. 检查代码中是否正确调用了 `getSafeImageUrl` 函数
3. 确认 `isValidImageUrl` 函数正常工作

## 🎯 下一步

完成以上步骤后，您的小程序就可以正常使用微信云开发了！
接下来可以：
1. 测试故事列表加载
2. 测试用户登录
3. 测试收藏功能
4. 测试 AI 故事生成

---

**祝您使用愉快！** 🎉
