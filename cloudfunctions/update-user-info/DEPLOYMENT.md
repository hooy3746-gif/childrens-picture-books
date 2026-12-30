# 用户信息更新功能 - 部署说明

## 功能概述

本功能用于在用户修改昵称或头像时，将更新后的用户信息同步保存到云数据库的 `users` 和 `profiles` 集合中。

## 已创建的文件

### 1. 云函数文件

**路径**: `native-miniprogram/cloudfunctions/update-user-info/`

包含以下文件：
- `index.js` - 云函数主逻辑
- `package.json` - 依赖配置
- `config.json` - 云函数配置

### 2. 前端工具函数

**路径**: `native-miniprogram/utils/db-service.js`

新增了 `updateUserInfo` 函数，用于前端调用。

## 部署步骤

### 步骤 1: 安装云函数依赖

在微信开发者工具中：

1. 右键点击 `cloudfunctions/update-user-info` 目录
2. 选择 **"在终端中打开"**
3. 执行以下命令安装依赖：

```bash
npm install
```

### 步骤 2: 上传并部署云函数

1. 右键点击 `cloudfunctions/update-user-info` 目录
2. 选择 **"上传并部署：云端安装依赖"**
3. 等待上传完成

### 步骤 3: 验证云数据库集合

确保云数据库中存在以下集合：
- `users` - 用户信息集合
- `profiles` - 用户资料集合

如果集合不存在，云函数会自动处理。

### 步骤 4: 测试功能

在小程序前端调用示例：

```javascript
var dbService = require('../../utils/db-service.js')

// 更新用户昵称
dbService.updateUserInfo(userId, {
  nickname: '新的昵称'
}, function(error, result) {
  if (error) {
    console.error('更新失败:', error)
    wx.showToast({
      title: '更新失败',
      icon: 'none'
    })
  } else {
    console.log('更新成功:', result)
    wx.showToast({
      title: '更新成功',
      icon: 'success'
    })
  }
})

// 更新用户头像
dbService.updateUserInfo(userId, {
  avatarUrl: 'https://example.com/avatar.jpg'
}, function(error, result) {
  // 处理结果
})

// 同时更新昵称和头像
dbService.updateUserInfo(userId, {
  nickname: '新的昵称',
  avatarUrl: 'https://example.com/avatar.jpg'
}, function(error, result) {
  // 处理结果
})
```

## 数据验证规则

### 昵称验证
- 必填项
- 长度：2-20 个字符
- 不能包含敏感词（管理员、系统、官方、微信、客服等）

### 头像 URL 验证
- 可选项
- 必须是有效的 URL 格式
- 支持的协议：http://, https://, cloud://
- 最大长度：500 字符

## 安全机制

1. **身份验证**: 通过云函数自动获取的 OPENID 验证用户身份
2. **权限控制**: 用户只能更新自己的信息，无法修改他人信息
3. **数据验证**: 严格验证输入数据格式和内容
4. **错误处理**: 完善的错误处理和友好的错误提示

## 错误代码说明

| 错误代码 | 说明 | 解决方案 |
|---------|------|---------|
| MISSING_USER_ID | 缺少用户 ID | 检查是否正确传递 userId 参数 |
| NO_UPDATE_DATA | 未提供更新数据 | 至少提供昵称或头像 URL 之一 |
| INVALID_NICKNAME | 昵称格式错误 | 检查昵称是否符合规则 |
| INVALID_AVATAR_URL | 头像 URL 格式错误 | 检查 URL 格式是否正确 |
| USER_NOT_FOUND | 用户不存在 | 检查 userId 是否正确 |
| PERMISSION_DENIED | 权限不足 | 确保用户只能修改自己的信息 |
| UPDATE_ERROR | 更新失败 | 查看详细信息，检查网络和数据库 |

## 需要同步更新的文件

### 前端页面示例

如果您的小程序有个人中心或设置页面，可以添加修改昵称和头像的功能：

```javascript
// pages/profile/profile.js
var dbService = require('../../utils/db-service.js')

Page({
  data: {
    userId: '',
    nickname: '',
    avatarUrl: ''
  },
  
  onLoad: function() {
    var userId = wx.getStorageSync('userId')
    this.setData({ userId: userId })
  },
  
  // 保存昵称
  saveNickname: function(e) {
    var newNickname = e.detail.value
    var that = this
    
    dbService.updateUserInfo(this.data.userId, {
      nickname: newNickname
    }, function(error, result) {
      if (error) {
        wx.showToast({
          title: error.message,
          icon: 'none'
        })
      } else {
        wx.showToast({
          title: '修改成功',
          icon: 'success'
        })
      }
    })
  },
  
  // 选择头像
  chooseAvatar: function() {
    var that = this
    wx.chooseImage({
      count: 1,
      success: function(res) {
        var tempFilePath = res.tempFilePaths[0]
        // 上传到云存储
        wx.cloud.uploadFile({
          cloudPath: 'avatar/' + that.data.userId + '.jpg',
          filePath: tempFilePath,
          success: function(uploadRes) {
            // 更新头像
            dbService.updateUserInfo(that.data.userId, {
              avatarUrl: uploadRes.fileID
            }, function(error, result) {
              if (!error) {
                that.setData({
                  avatarUrl: uploadRes.fileID
                })
                wx.showToast({
                  title: '修改成功',
                  icon: 'success'
                })
              }
            })
          }
        })
      }
    })
  }
})
```

## 日志查看

在微信开发者工具的控制台中可以查看：
- 前端调用日志：`[db-service]` 开头的日志
- 云函数日志：`[更新用户信息]` 开头的日志

在微信云开发控制台的云函数日志中可以查看云端执行日志。

## 注意事项

1. **云函数名称**: `update-user-info`（必须完全一致）
2. **数据库集合**: 确保 `users` 和 `profiles` 集合存在
3. **权限配置**: 云函数会自动处理权限验证，无需额外配置
4. **网络请求**: 确保小程序已配置合法的域名（如果使用外部图片 URL）

## 故障排查

### 问题 1: 云函数上传失败
- 检查 `package.json` 是否存在
- 确保已执行 `npm install`
- 检查网络连接

### 问题 2: 更新失败，提示权限不足
- 检查当前用户是否已登录
- 确认 `userId` 参数正确
- 查看云函数日志中的 OPENID 信息

### 问题 3: 数据未同步到 profiles 集合
- 检查 `profiles` 集合是否存在
- 查看云函数日志确认执行流程
- 验证用户记录是否存在

## 完成标志

✅ 云函数 `update-user-info` 已部署成功
✅ 前端 `db-service.js` 已添加 `updateUserInfo` 函数
✅ 测试调用成功，数据已保存到云数据库
✅ 本地缓存同步更新成功
