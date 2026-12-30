# 微信云开发云函数部署指南

## 目录结构

```
cloud-functions/
├── import-data/           # 数据导入云函数
│   ├── index.js          # 云函数入口文件
│   ├── package.json      # 依赖配置
│   └── config.json       # 云函数配置
└── functions-config.json  # 云函数总体配置
```

## 部署步骤

### 方法一：使用微信开发者工具（推荐）

#### 1. 打开微信开发者工具

1. 打开微信开发者工具
2. 导入项目 `e:\weapp\app-7r1nsdhlyw3l`

#### 2. 开通云开发

1. 点击工具栏的"云开发"按钮
2. 如果未开通，点击"开通云开发"
3. 创建环境，记录环境 ID（如：prod-1a2b3c4d）

#### 3. 上传云函数

**步骤 1：安装依赖**

```bash
cd cloud-functions/import-data
npm install
```

**步骤 2：在微信开发者工具中上传**

1. 在微信开发者工具中，切换到"云开发"面板
2. 点击"云函数"标签
3. 右键点击 `cloud-functions/import-data` 目录
4. 选择"上传并部署：云端安装依赖"
5. 等待上传完成

**步骤 3：验证云函数**

1. 在云开发控制台的"云函数"页面查看 `import-data` 函数
2. 确认状态为"部署成功"
3. 点击函数名称进入详情页

### 方法二：使用命令行工具

#### 1. 安装微信云开发 CLI

```bash
npm install -g @cloudbase/cli
```

#### 2. 登录微信云开发

```bash
cloudbase login
```

按提示完成登录。

#### 3. 部署云函数

```bash
# 切换到云函数目录
cd cloud-functions/import-data

# 安装依赖
npm install

# 部署云函数（替换 YOUR_ENV_ID 为你的环境 ID）
cloudbase function deploy import-data --env YOUR_ENV_ID
```

## 测试云函数

### 在微信开发者工具中测试

1. 在云开发控制台找到 `import-data` 函数
2. 点击"测试"按钮
3. 输入测试参数：

```json
{
  "tableName": "profiles",
  "data": [
    {
      "id": "test-user-001",
      "nickname": "测试用户",
      "gender": "male",
      "avatar_url": "https://example.com/avatar.png",
      "created_at": "2025-01-01T00:00:00Z",
      "updated_at": "2025-01-01T00:00:00Z"
    }
  ]
}
```

4. 点击"运行测试"
5. 查看测试结果

### 在小程序中调用

```javascript
// 在小程序中调用云函数
const wx = require('wx')

wx.cloud.callFunction({
  name: 'import-data',
  data: {
    tableName: 'profiles',
    data: [
      {
        id: 'user-001',
        nickname: '测试用户',
        gender: 'male'
      }
    ]
  },
  success: res => {
    console.log('导入成功:', res.result)
  },
  fail: err => {
    console.error('导入失败:', err)
  }
})
```

## 批量导入数据

### 使用云函数批量导入

创建导入脚本 `scripts/deploy-and-import.js`：

```javascript
const fs = require('fs')
const path = require('path')
const wx = require('wx-server-sdk')

// 初始化
wx.init({
  env: 'your-env-id'
})

// 读取导出数据
const exportFile = path.join(__dirname, '../exports/supabase-data.json')
const data = JSON.parse(fs.readFileSync(exportFile, 'utf-8'))

// 导入顺序（考虑依赖关系）
const importOrder = [
  'profiles',
  'stories',
  'achievements',
  'voice_profiles',
  'user_preferences',
  // ... 其他表
]

// 批量导入
async function batchImport() {
  for (const tableName of importOrder) {
    const records = data[tableName] || []
    
    if (records.length === 0) {
      console.log(`跳过 ${tableName}：无数据`)
      continue
    }

    console.log(`\n正在导入 ${tableName} (${records.length} 条)...`)

    // 分批导入（每批 100 条）
    const batchSize = 100
    for (let i = 0; i < records.length; i += batchSize) {
      const batch = records.slice(i, i + batchSize)
      
      try {
        const result = await wx.cloud.callFunction({
          name: 'import-data',
          data: {
            tableName,
            data: batch,
            batchIndex: i / batchSize
          }
        })

        console.log(`  批次 ${i / batchSize}: 成功 ${result.success}, 失败 ${result.failed}`)
        
        // 延迟避免限流
        await new Promise(resolve => setTimeout(resolve, 500))
        
      } catch (error) {
        console.error(`  批次 ${i / batchSize} 失败:`, error)
      }
    }
  }
}

batchImport().catch(console.error)
```

## 云函数配置说明

### config.json 配置项

```json
{
  "permissions": {
    "openapi": []
  },
  "timeout": 300,
  "envVariables": {
    "KEY": "VALUE"
  },
  "triggers": []
}
```

- **permissions**: 云函数权限配置
- **timeout**: 超时时间（秒），最大 300 秒
- **envVariables**: 环境变量
- **triggers**: 触发器配置

### 环境变量

可以在云开发控制台设置环境变量：

1. 进入云开发控制台
2. 选择"云函数"
3. 点击 `import-data` 函数
4. 在"配置"标签页添加环境变量

## 监控和日志

### 查看云函数日志

1. 进入云开发控制台
2. 选择"云函数"
3. 点击 `import-data` 函数
4. 选择"日志"标签页
5. 查看函数执行日志

### 云函数监控

在云开发控制台可以查看：

- 调用次数
- 错误次数
- 平均耗时
- 超时次数

## 常见问题

### Q1: 云函数上传失败

**解决方案：**
1. 检查网络连接
2. 确认已开通云开发
3. 检查 `package.json` 格式是否正确
4. 重新安装依赖：`rm -rf node_modules && npm install`

### Q2: 云函数执行超时

**解决方案：**
1. 增加超时时间（最大 300 秒）
2. 减少单次导入的数据量
3. 优化代码逻辑

### Q3: 内存不足

**解决方案：**
1. 在 `config.json` 中增加 `memorySize`
2. 减少单次处理的数据量
3. 使用流式处理

### Q4: 权限错误

**解决方案：**
1. 在云开发控制台设置数据库权限
2. 确保云函数有写入权限
3. 检查 RLS 策略

## 最佳实践

1. **分批导入**：每批不超过 100 条记录
2. **错误处理**：记录失败的数据便于重试
3. **进度追踪**：记录已导入的批次
4. **延迟控制**：批次间添加延迟避免限流
5. **日志记录**：详细记录导入过程

## 回滚方案

如果需要回滚：

1. 在云开发控制台删除导入的数据
2. 从 Supabase 重新导出数据
3. 重新执行导入流程

---

**最后更新**: 2025 年
**版本**: 1.0
