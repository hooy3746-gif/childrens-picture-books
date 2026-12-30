AI 图片后台任务处理器

部署后需要在云开发控制台为集合 `ai_image_jobs` 新增数据库触发器，触发目标选择 `ai-image-job-worker`。

建议配置：
- 触发操作：新增记录
- 集合：`ai_image_jobs`
- 过滤条件：`status == "queued"`

这样小程序前端只负责提交任务，真正的图片处理由后台触发器执行，不会再卡在 `cloud.callFunction` 的 3 秒同步窗口里。
