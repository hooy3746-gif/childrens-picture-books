const {createAiProxyHandlers} = require('./ai-proxy')

const handlers = createAiProxyHandlers({
  tag: 'AI 图片任务后台处理'
})

function extractTriggerPayload(event) {
  const data = event && event.data ? event.data : event || {}
  const doc =
    data.doc ||
    event?.doc ||
    (data && typeof data === 'object' && (data.id || data._id) ? data : null)

  return {
    dataType: data.dataType || event?.dataType || '',
    doc,
    docId: doc?.id || data.docId || event?.docId || doc?._id || data.id || data._id || event?._id || ''
  }
}

exports.main = async (event) => {
  const directJobId = event && (event.jobId || event.job_id || event?.data?.jobId || event?.data?.job_id)
  const directAction = event && event.action
  const directForceProcess = !!(
    event &&
    (event.forceProcess || event.force_process || event?.data?.forceProcess || event?.data?.force_process)
  )

  if (directAction === 'processAsyncImageJob' || (!directAction && directJobId)) {
    return handlers.handleProcessAsyncImageJob({
      jobId: directJobId,
      forceProcess: directForceProcess
    })
  }

  if (directAction === 'getAsyncImageJob') {
    return handlers.handleGetAsyncImageJob({
      jobId: directJobId
    })
  }

  const payload = extractTriggerPayload(event)
  console.log('[ai-image-job-worker] 收到事件:', JSON.stringify({
    dataType: payload.dataType,
    docId: payload.docId,
    mongoId: payload.doc?._id || '',
    status: payload.doc?.status || '',
    action: payload.doc?.action || ''
  }))

  const normalizedDataType = String(payload.dataType || '').toLowerCase()
  if (normalizedDataType && !['insert', 'add', 'create'].includes(normalizedDataType)) {
    return {
      success: true,
      skipped: true,
      reason: `ignore-${payload.dataType}`
    }
  }

  if (!payload.docId) {
    return {
      success: true,
      skipped: true,
      reason: 'missing-doc-id'
    }
  }

  if (payload.doc && payload.doc.status && payload.doc.status !== 'queued') {
    return {
      success: true,
      skipped: true,
      reason: `ignore-status-${payload.doc.status}`
    }
  }

  return handlers.handleProcessAsyncImageJob({
    jobId: payload.docId,
    forceProcess: true
  })
}
