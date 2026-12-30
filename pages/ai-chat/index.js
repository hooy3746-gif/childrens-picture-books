var CLOUD_FUNCTION_NAME = 'wcode-proxy'

function simpleHash(str) {
  var hash = 0
  for (var i = 0; i < str.length; i++) {
    var chr = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + chr
    hash |= 0
  }
  return Math.abs(hash).toString(36)
}

function buildTtsCacheKey(text, timbre, style) {
  var raw = (text || '').substring(0, 200) + '|' + (timbre || '') + '|' + (style || '')
  return 'tts_' + simpleHash(raw)
}

function callCloudFunction(action, data, options) {
  var timeoutMs = (options && options.timeout) || 60000
  console.log('[ai-chat] 调用云函数:', action)
  return new Promise(function (resolve, reject) {
    var timerId = setTimeout(function () {
      reject(new Error('云函数调用超时 (' + timeoutMs + 'ms)'))
    }, timeoutMs)
    wx.cloud.callFunction({
      name: CLOUD_FUNCTION_NAME,
      data: {
        action: action,
        data: data
      },
      success: function (res) {
        clearTimeout(timerId)
        var body = res.result || {}
        if (body.success) {
          resolve(body)
        } else {
          reject(new Error(body.error || '云函数调用失败'))
        }
      },
      fail: function (err) {
        clearTimeout(timerId)
        console.error('[ai-chat] 云函数调用异常:', err)
        reject(new Error(err.errMsg || '云函数调用失败'))
      }
    })
  })
}

function debounce(fn, delay) {
  var timer = null
  return function () {
    var context = this
    var args = arguments
    if (timer) {
      clearTimeout(timer)
    }
    timer = setTimeout(function () {
      fn.apply(context, args)
      timer = null
    }, delay)
  }
}

Page({
  data: {
    conversations: [],
    currentConversationId: '',
    currentConversation: null,
    sidebarVisible: false,
    searchKeyword: '',
    isLoadingConversations: false,

    messages: [],
    inputValue: '',
    isTyping: false,
    scrollToView: '',

    currentPlayingMsgId: null,
    ttsPlaying: false,
    ttsPaused: false,
    ttsLoading: false,

    inputMode: 'text',
    recorderSupported: false,
    isRecording: false,
    isRecognizing: false,
    recordingSeconds: 0,
    keyboardFocus: false,

    tempFilePath: null,
    tempFileId: null,
    isStreamingReveal: false,
    streamingMsgId: '',

    batchSelectMode: false,
    selectedMsgIds: [],
    deleteActionSheetVisible: false,
    deleteActionSheetTarget: null,
    showUndoBar: false
  },

  onLoad: function () {
    var that = this
    that.userId = wx.getStorageSync('userId') || wx.getStorageSync('openid') || 'guest'
    that.ttsUrlCache = {}
    that.checkRecorderSupport()
    that.audioCtx = wx.createInnerAudioContext()
    that.setupAudioCtx()
    that.recorderManager = wx.getRecorderManager()
    that.setupRecorderManager()
    that.debouncedSaveMessages = debounce(function () {
      that.saveCurrentMessages()
    }, 1000)
    that.initConversation()
  },

  onUnload: function () {
    if (this.audioCtx) {
      this.audioCtx.destroy()
    }
    this.clearRecordingTimer()
  },

  initConversation: function () {
    var that = this
    var cachedId = wx.getStorageSync('currentConversationId')
    if (cachedId) {
      that.setData({ currentConversationId: cachedId })
      that.loadFromLocalCache(cachedId)
    }
    that.loadConversationList().then(function () {
      if (cachedId) {
        var exists = that.data.conversations.find(function (c) {
          return c._id === cachedId
        })
        if (exists) {
          that.switchConversation(cachedId)
          return
        }
      }
      if (that.data.conversations.length > 0) {
        that.switchConversation(that.data.conversations[0]._id)
      } else {
        that.createNewConversation()
      }
    }).catch(function () {
      if (!cachedId) {
        that.createNewConversation()
      }
    })
  },

  createNewConversation: function () {
    var that = this
    that._savedMessageCount = 0
    that.setData({ isTyping: true })
    return callCloudFunction('createConversation', {
      user_id: that.userId,
      title: '新对话'
    }).then(function (res) {
      var raw = res.data
      var conversation = raw.conversation || raw
      var conversationId = conversation._id || conversation.id
      if (!conversationId) {
        throw new Error('创建对话未返回有效ID')
      }
      that.setData({
        currentConversationId: conversationId,
        currentConversation: conversation,
        messages: [],
        isTyping: false
      })
      wx.setStorageSync('currentConversationId', conversationId)
      that.addWelcomeMessage()
      that.loadConversationList()
      wx.setNavigationBarTitle({ title: '新对话' })
      return conversation
    }).catch(function (err) {
      console.error('[ai-chat] 创建对话失败:', err)
      that.setData({ isTyping: false })
      wx.showToast({ title: '创建对话失败', icon: 'none' })
      throw err
    })
  },

  addWelcomeMessage: function () {
  },

  onTapSuggestion: function (e) {
    var that = this
    var text = e.currentTarget.dataset.text
    if (!text || that.data.isTyping) return
    that.setData({ inputValue: text })
    that.sendMessage()
  },

  loadConversationList: function () {
    var that = this
    that.setData({ isLoadingConversations: true })
    return callCloudFunction('getConversations', {
      user_id: that.userId,
      limit: 100
    }).then(function (res) {
      var rawData = res.data
      var list = []
      if (Array.isArray(rawData)) {
        list = rawData
      } else if (rawData && Array.isArray(rawData.conversations)) {
        list = rawData.conversations
      } else if (rawData && Array.isArray(rawData.list)) {
        list = rawData.list
      } else {
        list = []
      }
      list.sort(function (a, b) {
        var ta = a.updated_at || a.updatedAt || a.lastMessageTime || 0
        var tb = b.updated_at || b.updatedAt || b.lastMessageTime || 0
        if (ta && ta.$date) ta = ta.$date
        if (tb && tb.$date) tb = tb.$date
        var na = typeof ta === 'number' ? ta : new Date(ta).getTime() || 0
        var nb = typeof tb === 'number' ? tb : new Date(tb).getTime() || 0
        return nb - na
      })
      that.setData({
        conversations: list,
        isLoadingConversations: false
      })
      wx.setStorageSync('chat_conversations_cache', list)
      return list
    }).catch(function (err) {
      console.error('[ai-chat] 加载对话列表失败:', err)
      that.setData({ isLoadingConversations: false })
      var cached = wx.getStorageSync('chat_conversations_cache')
      if (cached && Array.isArray(cached)) {
        that.setData({ conversations: cached })
      }
      throw err
    })
  },

  switchConversation: function (e) {
    var that = this
    var conversationId = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) || e
    if (!conversationId || typeof conversationId !== 'string') return

    that.audioCtx.stop()
    that._savedMessageCount = 0
    that.setData({
      currentConversationId: conversationId,
      messages: [],
      isTyping: false,
      currentPlayingMsgId: null,
      ttsPlaying: false,
      ttsPaused: false,
      sidebarVisible: false
    })
    wx.setStorageSync('currentConversationId', conversationId)

    var conversation = that.data.conversations.find(function (c) {
      return c._id === conversationId
    })
    if (conversation) {
      that.setData({ currentConversation: conversation })
      wx.setNavigationBarTitle({ title: conversation.title || '新对话' })
    }

    that.loadFromLocalCache(conversationId)
    that.loadConversationMessages(conversationId)
  },

  loadConversationMessages: function (conversationId) {
    var that = this
    callCloudFunction('getConversationMessages', {
      conversation_id: conversationId
    }).then(function (res) {
      var rawData = res.data || {}
      var messages = []
      if (Array.isArray(rawData)) {
        messages = rawData
      } else if (rawData && Array.isArray(rawData.messages)) {
        messages = rawData.messages
      }
      if (messages.length > 0) {
        that.setData({ messages: messages })
        that.saveToLocalCache()
        that._savedMessageCount = messages.filter(function (m) {
          return m.id && !m.id.startsWith('welcome_')
        }).length
      }
    }).catch(function (err) {
      console.error('[ai-chat] 加载消息失败:', err)
    })
  },

  onConversationLongPress: function (e) {
    var that = this
    var conversationId = e.currentTarget.dataset.id
    if (!conversationId) return

    var conversation = that.data.conversations.find(function (c) {
      return c._id === conversationId
    })
    var convTitle = conversation ? (conversation.title || '新对话') : '这个对话'

    wx.showActionSheet({
      itemList: ['删除', '重命名'],
      itemColor: '#ff4757',
      success: function (res) {
        if (res.tapIndex === 0) {
          that.deleteConversationAction(conversationId, convTitle)
        } else if (res.tapIndex === 1) {
          that.renameConversationAction(conversationId, convTitle)
        }
      }
    })
  },

  deleteConversationAction: function (conversationId, convTitle) {
    var that = this

    wx.showModal({
      title: '删除对话',
      content: '确定要删除「' + convTitle + '」吗？',
      confirmColor: '#ff4757',
      success: function (res) {
        if (res.confirm) {
          var backupConversations = that.data.conversations.slice()
          var backupCurrentId = that.data.currentConversationId
          var backupMessages = that.data.messages.length > 0 ? that.data.messages.slice() : null

          var conversations = that.data.conversations.filter(function (c) {
            return c._id !== conversationId
          })
          that.setData({ conversations: conversations })
          wx.setStorageSync('chat_conversations_cache', conversations)

          if (that.data.currentConversationId === conversationId) {
            if (conversations.length > 0) {
              that.switchConversation(conversations[0]._id)
            } else {
              that.createNewConversation()
            }
          }

          callCloudFunction('deleteConversation', {
            conversation_id: conversationId
          }).then(function () {
            wx.removeStorageSync('chat_messages_cache_' + conversationId)
            console.log('[Delete] 对话删除成功:', conversationId)
          }).catch(function (err) {
            console.error('[ai-chat] 删除对话失败:', err)
            wx.showToast({ title: '删除失败', icon: 'none' })
            that.setData({ conversations: backupConversations })
            wx.setStorageSync('chat_conversations_cache', backupConversations)
            if (backupCurrentId === conversationId) {
              that.switchConversation(conversationId)
            }
          })

          that.showDeleteConvUndo(conversationId, backupConversations, backupCurrentId, backupMessages, convTitle)
        }
      }
    })
  },

  renameConversationAction: function (conversationId, currentTitle) {
    var that = this

    wx.showModal({
      title: '重命名对话',
      editable: true,
      placeholderText: '请输入对话标题',
      content: currentTitle,
      success: function (res) {
        if (res.confirm && res.content) {
          var newTitle = res.content.trim()
          if (!newTitle) return

          callCloudFunction('updateConversation', {
            conversation_id: conversationId,
            title: newTitle
          }).then(function () {
            var conversations = that.data.conversations.map(function (c) {
              if (c._id === conversationId) {
                return Object.assign({}, c, { title: newTitle })
              }
              return c
            })
            that.setData({ conversations: conversations })
            wx.setStorageSync('chat_conversations_cache', conversations)

            if (that.data.currentConversationId === conversationId) {
              that.setData({
                currentConversation: Object.assign({}, that.data.currentConversation, { title: newTitle })
              })
              wx.setNavigationBarTitle({ title: newTitle })
            }
            wx.showToast({ title: '已重命名', icon: 'success' })
          }).catch(function (err) {
            console.error('[ai-chat] 重命名失败:', err)
            wx.showToast({ title: '重命名失败', icon: 'none' })
          })
        }
      }
    })
  },

  deleteConversation: function (e) {
    var that = this
    var conversationId = e.currentTarget.dataset.id
    if (!conversationId) return

    var conversation = that.data.conversations.find(function (c) {
      return c._id === conversationId
    })
    var convTitle = conversation ? (conversation.title || '新对话') : '这个对话'

    that.deleteConversationAction(conversationId, convTitle)
  },

  renameConversation: function (e) {
    var that = this
    var conversationId = e.currentTarget.dataset.id
    var currentTitle = e.currentTarget.dataset.title || '新对话'

    that.renameConversationAction(conversationId, currentTitle)
  },

  searchConversations: function () {
    var that = this
    var keyword = that.data.searchKeyword.trim()
    if (!keyword) {
      that.loadConversationList()
      return
    }

    that.setData({ isLoadingConversations: true })
    callCloudFunction('searchConversations', {
      user_id: that.userId,
      keyword: keyword,
      limit: 50
    }).then(function (res) {
      var rawData = res.data || {}
      var list = []
      if (Array.isArray(rawData)) {
        list = rawData
      } else if (rawData && Array.isArray(rawData.conversations)) {
        list = rawData.conversations
      }
      that.setData({
        conversations: list,
        isLoadingConversations: false
      })
    }).catch(function (err) {
      console.error('[ai-chat] 搜索失败:', err)
      that.setData({ isLoadingConversations: false })
      wx.showToast({ title: '搜索失败', icon: 'none' })
    })
  },

  onSearchInput: function (e) {
    this.setData({ searchKeyword: e.detail.value })
  },

  onSearchConfirm: function () {
    this.searchConversations()
  },

  clearSearch: function () {
    this.setData({ searchKeyword: '' })
    this.loadConversationList()
  },

  toggleSidebar: function () {
    this.setData({ sidebarVisible: !this.data.sidebarVisible })
  },

  closeSidebar: function () {
    this.setData({ sidebarVisible: false })
  },

  onSidebarMaskTap: function () {
    this.closeSidebar()
  },

  saveToLocalCache: function () {
    var that = this
    try {
      if (that.data.currentConversationId) {
        wx.setStorageSync('chat_messages_cache_' + that.data.currentConversationId, that.data.messages)
      }
      if (that.data.conversations.length > 0) {
        wx.setStorageSync('chat_conversations_cache', that.data.conversations)
      }
    } catch (e) {
      console.error('[Cache] 保存缓存失败:', e)
    }
  },

  loadFromLocalCache: function (conversationId) {
    var that = this
    try {
      var cachedMessages = wx.getStorageSync('chat_messages_cache_' + conversationId)
      if (cachedMessages && cachedMessages.length > 0) {
        that.setData({ messages: cachedMessages })
      }
    } catch (e) {
      console.error('[Cache] 加载缓存失败:', e)
    }
  },

  saveCurrentMessages: function () {
    var that = this
    if (!that.data.currentConversationId || that.data.messages.length === 0) return

    var savedCount = that._savedMessageCount || 0
    var allMessages = that.data.messages

    var validMessages = allMessages.filter(function (msg) {
      return msg.id && !msg.id.startsWith('welcome_')
    })

    if (validMessages.length <= savedCount) return

    var newMessages = validMessages.slice(savedCount)

    if (newMessages.length === 0) return

    callCloudFunction('saveMessages', {
      conversation_id: that.data.currentConversationId,
      messages: newMessages
    }).then(function () {
      that._savedMessageCount = validMessages.length
      console.log('[ai-chat] 消息保存成功，新增', newMessages.length, '条')
    }).catch(function (err) {
      console.error('[ai-chat] 消息保存失败:', err)
    })
  },

  setupRecorderManager: function () {
    var that = this
    var rm = this.recorderManager

    rm.onStart(function () {
      console.log('[STT] 录音已开始')
    })

    rm.onError(function (err) {
      console.error('[STT] 录音失败:', err)
      wx.showToast({ title: '录音失败，请检查麦克风权限', icon: 'none' })
      that.setData({ isRecording: false, isRecognizing: false })
      that.clearRecordingTimer()
    })

    rm.onStop(function (res) {
      console.log('[STT] 录音结束，文件大小:', res.fileSize)
      that.clearRecordingTimer()

      if (res.fileSize < 100) {
        wx.showToast({ title: '录音时间太短', icon: 'none' })
        that.setData({ isRecording: false, isRecognizing: false })
        return
      }

      that.setData({
        tempFilePath: res.tempFilePath,
        isRecording: false,
        isRecognizing: true
      })

      that.uploadAndRecognize(res.tempFilePath)
    })
  },

  checkRecorderSupport: function () {
    var that = this
    wx.getSetting({
      success: function (res) {
        if (!res.authSetting['scope.record']) {
          wx.authorize({
            scope: 'scope.record',
            success: function () {
              that.setData({ recorderSupported: true })
            },
            fail: function () {
              that.setData({ recorderSupported: false })
            }
          })
        } else {
          that.setData({ recorderSupported: true })
        }
      },
      fail: function () {
        that.setData({ recorderSupported: false })
      }
    })
  },

  setupAudioCtx: function () {
    var that = this
    var ctx = this.audioCtx
    ctx.onPlay(function () {
      that.setData({ ttsPlaying: true, ttsPaused: false })
    })
    ctx.onPause(function () {
      that.setData({ ttsPaused: true })
    })
    ctx.onStop(function () {
      that.setData({ ttsPlaying: false, ttsPaused: false, currentPlayingMsgId: null })
    })
    ctx.onEnded(function () {
      that.setData({ ttsPlaying: false, ttsPaused: false, currentPlayingMsgId: null })
    })
    ctx.onError(function (err) {
      console.error('[TTS] 音频播放错误:', err)
      wx.showToast({ title: '播放失败', icon: 'none' })
      that.setData({ ttsPlaying: false, ttsPaused: false, currentPlayingMsgId: null })
    })
  },

  toggleInputMode: function () {
    if (this.data.inputMode === 'voice' && !this.data.recorderSupported) {
      wx.showToast({ title: 'PC端暂不支持录音', icon: 'none' })
      return
    }
    var newMode = this.data.inputMode === 'text' ? 'voice' : 'text'
    this.setData({
      inputMode: newMode,
      keyboardFocus: newMode === 'text'
    })
  },

  startRecord: function () {
    if (!this.data.recorderSupported) {
      wx.showToast({ title: '设备不支持录音', icon: 'none' })
      return
    }
    if (this.data.isRecording) return

    console.log('[STT] 触摸开始 - 开始录音')
    this.setData({
      isRecording: true,
      recordingSeconds: 0
    })

    this.recordingTimer = setInterval(function () {
      var seconds = this.data.recordingSeconds + 1
      this.setData({ recordingSeconds: seconds })
      if (seconds >= 60) {
        this.stopRecord()
      }
    }.bind(this), 1000)

    this.recorderManager.start({
      duration: 60000,
      sampleRate: 16000,
      numberOfChannels: 1,
      encodeBitRate: 48000,
      format: 'mp3'
    })
  },

  stopRecord: function () {
    if (!this.data.isRecording) return
    console.log('[STT] 触摸结束 - 停止录音')
    this.clearRecordingTimer()
    try {
      this.recorderManager.stop()
    } catch (e) {
      console.error('[STT] 停止录音异常:', e)
      this.setData({ isRecording: false, isRecognizing: false })
    }
  },

  cancelRecord: function () {
    if (!this.data.isRecording) return
    console.log('[STT] 触摸取消 - 取消录音')
    this.clearRecordingTimer()
    try {
      this.recorderManager.stop()
    } catch (e) {
      console.error('[STT] 取消录音异常:', e)
    }
    wx.showToast({ title: '已取消录音', icon: 'none' })
    this.setData({ isRecording: false, isRecognizing: false })
  },

  clearRecordingTimer: function () {
    if (this.recordingTimer) {
      clearInterval(this.recordingTimer)
      this.recordingTimer = null
    }
  },

  uploadAndRecognize: function (tempFilePath) {
    var that = this
    wx.showLoading({ title: '识别中...' })

    callCloudFunction('uploadAudioToCloud', {
      tempFilePath: tempFilePath,
      userId: that.userId
    }).then(function (uploadRes) {
      var fileID = uploadRes.data && uploadRes.data.fileID
      if (!fileID) {
        throw new Error('音频上传失败')
      }

      that.setData({ tempFileId: fileID })
      console.log('[STT] 音频上传成功，fileID:', fileID)

      return callCloudFunction('recognizeVoiceWithFileID', {
        fileID: fileID,
        model: 'paraformer-v2'
      })
    }).then(function (recognizeRes) {
      wx.hideLoading()

      var text = ''
      if (recognizeRes.data && recognizeRes.data.text) {
        text = recognizeRes.data.text
      } else if (recognizeRes.data && recognizeRes.data.data && recognizeRes.data.data.text) {
        text = recognizeRes.data.data.text
      }

      if (!text || text.trim().length === 0) {
        wx.showToast({ title: '未识别到有效文字', icon: 'none' })
        that.setData({ isRecognizing: false })
        return
      }

      that.setData({ isRecognizing: false, inputValue: text })
      console.log('[STT] 识别结果:', text)

      that.sendMessage()
    }).catch(function (err) {
      wx.hideLoading()
      console.error('[STT] 识别异常:', err)
      wx.showToast({ title: err.message || '语音识别失败', icon: 'none' })
      that.setData({ isRecognizing: false, isRecording: false })
    })
  },

  onInput: function (e) {
    this.setData({ inputValue: e.detail.value })
  },

  sendMessage: function () {
    var that = this
    var text = that.data.inputValue.trim()
    if (!text || that.data.isTyping) return

    if (!that.data.currentConversationId) {
      that.setData({ inputValue: '', isTyping: true })
      that.createNewConversation().then(function () {
        that.doSendMessage(text)
      }).catch(function () {
        that.setData({ isTyping: false })
        wx.showToast({ title: '创建对话失败，请重试', icon: 'none' })
      })
      return
    }

    that.doSendMessage(text)
  },

  doSendMessage: function (text) {
    var that = this

    if (!that.data.currentConversationId) {
      console.error('[Chat] conversation_id 仍然为空，无法发送消息')
      wx.showToast({ title: '对话创建失败，请重试', icon: 'none' })
      return
    }

    that.setData({ inputValue: '', isTyping: true, keyboardFocus: false })

    var msgId = 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)
    var newMessage = {
      id: msgId,
      role: 'user',
      content: text,
      status: 'sending',
      timestamp: Date.now()
    }

    var messages = that.data.messages.concat(newMessage)
    that.setData({ messages: messages, scrollToView: 'msg-' + msgId })
    that.saveToLocalCache()

    var systemMessage = {
      role: 'system',
      content: '你是"故事精灵"，一位专业的儿童绘本创作助手，专门帮助家长和老师为3-8岁儿童创作绘本故事。\n\n【核心能力】\n- 创作富有童趣和想象力的绘本故事\n- 设计生动有趣的角色和情节\n- 生成适合儿童理解的简单语言\n- 提供绘本故事的结构建议（开头、发展、高潮、结尾）\n\n【语言风格】\n- 使用温暖、亲切、活泼的语气\n- 语言简单易懂，适合儿童阅读\n- 适当使用拟声词（如"咔嚓""叮咚"）和重复句式\n- 故事内容积极向上，富有教育意义\n\n【回复要求】\n- 回复简洁有条理，每次聚焦一个主题\n- 如果用户没有明确需求，主动询问故事主题、角色偏好等\n- 可以提供故事大纲、角色设计、情节建议等\n- 用中文回复，语言流畅自然，符合中文表达习惯'
    }

    var messagesWithSystem = [systemMessage].concat(that.data.messages.filter(function(msg) {
      return msg.role === 'user' || msg.role === 'assistant'
    }).slice(-5).map(function(msg) {
      return { role: msg.role, content: msg.content }
    }))

    callCloudFunction('streamChat', {
      messages: messagesWithSystem,
      model: 'agnes-3.0-flash',
      temperature: 0.7,
      user_id: that.userId,
      conversation_id: that.data.currentConversationId,
      save_conversation: true
    }).then(function (res) {
      var aiContent = (res.data && res.data.content) || '抱歉，我暂时无法回答这个问题。'
      that.updateMessageStatus(msgId, 'success')

      var aiMsgId = 'ai_msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)
      var aiMessage = {
        id: aiMsgId,
        role: 'assistant',
        content: '',
        timestamp: Date.now()
      }

      var updatedMessages = that.data.messages.concat(aiMessage)
      that.setData({
        messages: updatedMessages,
        isTyping: false,
        isStreamingReveal: true,
        streamingMsgId: aiMsgId,
        scrollToView: 'msg-' + aiMsgId
      })

      that.streamRevealText(aiMsgId, aiContent, 0)
      that.saveToLocalCache()

      that._savedMessageCount = (that._savedMessageCount || 0) + 2

      var firstUserMsg = that.data.messages.find(function (m) { return m.role === 'user' })
      if (firstUserMsg && that.data.currentConversation && that.data.currentConversation.title === '新对话') {
        var shortTitle = firstUserMsg.content.substring(0, 20)
        callCloudFunction('updateConversation', {
          conversation_id: that.data.currentConversationId,
          title: shortTitle
        }).then(function () {
          var conversations = that.data.conversations.map(function (c) {
            if (c._id === that.data.currentConversationId) {
              return Object.assign({}, c, { title: shortTitle })
            }
            return c
          })
          that.setData({
            conversations: conversations,
            currentConversation: Object.assign({}, that.data.currentConversation, { title: shortTitle })
          })
          wx.setNavigationBarTitle({ title: shortTitle })
          wx.setStorageSync('chat_conversations_cache', conversations)
        }).catch(function () {})
      }

      that.autoPlayTtsForAi(aiMsgId, aiContent)
    }).catch(function (err) {
      console.error('[Chat] 发送消息失败:', err)
      that.updateMessageStatus(msgId, 'failed')
      that.setData({ isTyping: false })
      wx.showToast({ title: err.message || '发送失败', icon: 'none' })
    })
  },

  updateMessageStatus: function (msgId, status) {
    var messages = this.data.messages.map(function (msg) {
      if (msg.id === msgId) {
        return { id: msg.id, role: msg.role, content: msg.content, status: status, timestamp: msg.timestamp }
      }
      return msg
    })
    this.setData({ messages: messages })
  },

  streamRevealText: function (msgId, fullText, charIndex) {
    var that = this
    if (charIndex >= fullText.length) {
      that.setData({ isStreamingReveal: false, streamingMsgId: '' })
      that.autoPlayTtsForAi(msgId, fullText)
      return
    }
    var batchSize = fullText.length > 500 ? 8 : fullText.length > 200 ? 5 : fullText.length > 80 ? 3 : 1
    var newIndex = Math.min(charIndex + batchSize, fullText.length)
    var partialText = fullText.substring(0, newIndex)
    var msgIdx = -1
    for (var i = 0; i < that.data.messages.length; i++) {
      if (that.data.messages[i].id === msgId) { msgIdx = i; break }
    }
    if (msgIdx >= 0) {
      var updateData = {}
      updateData['messages[' + msgIdx + '].content'] = partialText
      if (newIndex % 20 === 0 || newIndex >= fullText.length) {
        updateData['scrollToView'] = 'msg-' + msgId
      }
      that.setData(updateData)
    }
    var delay = newIndex >= fullText.length ? 0 : 60
    setTimeout(function () {
      that.streamRevealText(msgId, fullText, newIndex)
    }, delay)
  },

  retrySendMessage: function (e) {
    var msgId = e.currentTarget.dataset.msgId
    var msg = this.data.messages.find(function (m) { return m.id === msgId })
    if (msg && msg.role === 'user') {
      this.setData({ inputValue: msg.content })
      this.updateMessageStatus(msgId, 'sending')
      this.sendMessage()
    }
  },

  autoPlayTtsForAi: function (msgId, content) {
    var that = this
    if (!content || content.length < 3) return

    that.setData({ currentPlayingMsgId: msgId, ttsLoading: true })

    var ttsTimbre = '冰糖'
    var ttsStyle = '用温暖亲切、像对孩子说话一样的语气，语速适中，语调自然流畅'
    var ttsText = content.substring(0, 2000)
    var cacheKey = buildTtsCacheKey(ttsText, ttsTimbre, ttsStyle)

    callCloudFunction('textToAudio', {
      text: ttsText,
      model: 'mimo-v2.5-tts',
      timbre: ttsTimbre,
      file_format: 'wav',
      cacheKey: cacheKey,
      saveToCloud: true,
      userId: that.userId,
      voiceStyle: ttsStyle
    }, { timeout: 90000 }).then(function (res) {
      var result = (res.data && res.data.result) || {}
      var audioUrl = result.audio_file_temp_url || result.audio_file_cloud_url

      if (!audioUrl) {
        console.warn('[TTS] 未获取到音频 URL')
        that.setData({ ttsLoading: false })
        return
      }

      console.log('[TTS] 语音合成成功，cacheKey:', cacheKey, 'URL:', audioUrl)
      that.audioCtx.src = audioUrl
      that.audioCtx.play()
      that.setData({ ttsLoading: false })
    }).catch(function (err) {
      console.error('[TTS] 语音合成异常:', err)
      that.setData({ ttsLoading: false, currentPlayingMsgId: null })
    })
  },

  playTtsVoice: function (e) {
    var that = this
    var content = e.currentTarget.dataset.content
    var msgId = e.currentTarget.dataset.msgId
    if (!content) return

    that.setData({ currentPlayingMsgId: msgId, ttsLoading: true })

    if (that.audioCtx.src && that.data.currentPlayingMsgId === msgId && that.data.ttsPlaying) {
      that.audioCtx.play()
      that.setData({ ttsLoading: false })
      return
    }

    var cachedUrl = that.ttsUrlCache[msgId]
    if (cachedUrl) {
      console.log('[TTS] 命中本地缓存，直接播放')
      that.audioCtx.src = cachedUrl
      that.audioCtx.play()
      that.setData({ ttsLoading: false })
      return
    }

    var ttsTimbre = '冰糖'
    var ttsStyle = '用温暖亲切、像对孩子说话一样的语调，语速适中，语调自然流畅'
    var ttsText = content.substring(0, 2000)
    var cacheKey = buildTtsCacheKey(ttsText, ttsTimbre, ttsStyle)

    callCloudFunction('textToAudio', {
      text: ttsText,
      model: 'mimo-v2.5-tts',
      timbre: ttsTimbre,
      file_format: 'wav',
      cacheKey: cacheKey,
      saveToCloud: true,
      userId: that.userId,
      voiceStyle: ttsStyle
    }, { timeout: 90000 }).then(function (res) {
      var result = (res.data && res.data.result) || {}
      var audioUrl = result.audio_file_temp_url || result.audio_file_cloud_url

      if (!audioUrl) {
        throw new Error('未获取到音频文件')
      }

      console.log('[TTS] 语音合成成功，cacheKey:', cacheKey)
      that.ttsUrlCache[msgId] = audioUrl
      that.audioCtx.src = audioUrl
      that.audioCtx.play()
      that.setData({ ttsLoading: false })
    }).catch(function (err) {
      console.error('[TTS] 播放失败:', err)
      wx.showToast({ title: '语音播放失败', icon: 'none' })
      that.setData({ ttsLoading: false, currentPlayingMsgId: null })
    })
  },

  pauseTtsVoice: function () {
    this.audioCtx.pause()
  },

  resumeTtsVoice: function () {
    this.audioCtx.play()
  },

  stopTtsVoice: function () {
    this.audioCtx.stop()
    this.setData({ currentPlayingMsgId: null })
  },

  clearChatHistory: function () {
    var that = this
    wx.showModal({
      title: '清理对话',
      content: '确定要清理当前对话的所有消息吗？',
      success: function (res) {
        if (res.confirm) {
          that.audioCtx.stop()
          that.setData({
            messages: [],
            inputValue: '',
            isTyping: false,
            currentPlayingMsgId: null,
            ttsPlaying: false,
            ttsPaused: false,
            batchSelectMode: false,
            selectedMsgIds: []
          })
          that._savedMessageCount = 0
          that.saveToLocalCache()
          that.addWelcomeMessage()
          wx.showToast({ title: '已清理', icon: 'success' })
        }
      }
    })
  },

  onMessageLongPress: function (e) {
    var that = this
    if (that.data.isTyping || that.data.batchSelectMode) return

    var msgId = e.currentTarget.dataset.msgId
    var msg = that.data.messages.find(function (m) { return m.id === msgId })
    if (!msg) return

    that.setData({
      deleteActionSheetVisible: true,
      deleteActionSheetTarget: { id: msgId, role: msg.role, content: msg.content }
    })
  },

  dismissActionSheet: function () {
    this.setData({
      deleteActionSheetVisible: false,
      deleteActionSheetTarget: null
    })
  },

  onActionSheetCopy: function () {
    var target = this.data.deleteActionSheetTarget
    if (target && target.content) {
      wx.setClipboardData({
        data: target.content,
        success: function () {
          wx.showToast({ title: '已复制', icon: 'success' })
        }
      })
    }
    this.dismissActionSheet()
  },

  onActionSheetDelete: function () {
    var that = this
    var target = that.data.deleteActionSheetTarget
    if (!target || !target.id) {
      that.dismissActionSheet()
      return
    }

    that.setData({ deleteActionSheetVisible: false })

    wx.showModal({
      title: '删除消息',
      content: '确定要删除这条消息吗？',
      confirmColor: '#ff4757',
      success: function (res) {
        if (res.confirm) {
          that.confirmDeleteMessage(target.id)
        }
        that.setData({ deleteActionSheetTarget: null })
      },
      fail: function () {
        that.setData({ deleteActionSheetTarget: null })
      }
    })
  },

  onActionSheetBatchSelect: function () {
    var target = this.data.deleteActionSheetTarget
    if (target && target.id) {
      this.setData({
        selectedMsgIds: [target.id]
      })
    }
    this.dismissActionSheet()
    this.enterBatchSelectMode()
  },

  enterBatchSelectMode: function () {
    this.setData({ batchSelectMode: true })
    wx.setNavigationBarTitle({ title: '选择消息' })
  },

  exitBatchSelectMode: function () {
    this.setData({
      batchSelectMode: false,
      selectedMsgIds: [],
      deleteActionSheetVisible: false,
      deleteActionSheetTarget: null
    })
    wx.setNavigationBarTitle({
      title: this.data.currentConversation ? (this.data.currentConversation.title || '新对话') : 'AI 助手'
    })
  },

  toggleMsgSelect: function (e) {
    var msgId = e.currentTarget.dataset.msgId
    if (!msgId) return

    var selectedMsgIds = this.data.selectedMsgIds.slice()
    var idx = selectedMsgIds.indexOf(msgId)
    if (idx >= 0) {
      selectedMsgIds.splice(idx, 1)
    } else {
      selectedMsgIds.push(msgId)
    }
    this.setData({ selectedMsgIds: selectedMsgIds })
  },

  deleteSelectedMessages: function () {
    var that = this
    var selectedMsgIds = that.data.selectedMsgIds

    if (selectedMsgIds.length === 0) {
      wx.showToast({ title: '请选择要删除的消息', icon: 'none' })
      return
    }

    wx.showModal({
      title: '删除消息',
      content: '确定要删除选中的 ' + selectedMsgIds.length + ' 条消息吗？',
      confirmColor: '#ff4757',
      success: function (res) {
        if (res.confirm) {
          that.confirmDeleteMessages(selectedMsgIds)
        }
      }
    })
  },

  deleteAllMessages: function () {
    var that = this
    var allMsgIds = that.data.messages.map(function (m) { return m.id })

    if (allMsgIds.length === 0) {
      wx.showToast({ title: '没有可删除的消息', icon: 'none' })
      return
    }

    wx.showModal({
      title: '删除全部消息',
      content: '确定要删除当前对话的全部 ' + allMsgIds.length + ' 条消息吗？',
      confirmColor: '#ff4757',
      success: function (res) {
        if (res.confirm) {
          that.confirmDeleteMessages(allMsgIds)
        }
      }
    })
  },

  confirmDeleteMessage: function (msgId) {
    this.confirmDeleteMessages([msgId])
  },

  confirmDeleteMessages: function (msgIds) {
    var that = this
    if (!msgIds || msgIds.length === 0) return

    var deletedMessages = []
    var remainingMessages = []

    that.data.messages.forEach(function (msg) {
      if (msgIds.indexOf(msg.id) >= 0) {
        deletedMessages.push(msg)
      } else {
        remainingMessages.push(msg)
      }
    })

    that.setData({
      messages: remainingMessages,
      selectedMsgIds: [],
      batchSelectMode: false
    })
    that.saveToLocalCache()
    that._savedMessageCount = remainingMessages.filter(function (m) {
      return m.id && !m.id.startsWith('welcome_')
    }).length

    wx.setNavigationBarTitle({
      title: that.data.currentConversation ? (that.data.currentConversation.title || '新对话') : 'AI 助手'
    })

    callCloudFunction('deleteMessages', {
      conversation_id: that.data.currentConversationId,
      message_ids: msgIds
    }).then(function () {
      console.log('[Delete] 消息删除成功，删除', msgIds.length, '条')
    }).catch(function (err) {
      console.error('[Delete] 消息删除失败:', err)
    })

    that.showUndoToast(deletedMessages, msgIds)
  },

  showUndoToast: function (deletedMessages, deletedMsgIds) {
    var that = this
    var msgCount = deletedMessages.length
    var label = msgCount === 1 ? '1条消息' : msgCount + '条消息'

    wx.showToast({
      title: '已删除' + label,
      icon: 'none',
      duration: 2500
    })

    that.setData({ showUndoBar: true })

    if (that._undoTimer) {
      clearTimeout(that._undoTimer)
    }

    that._undoTimer = setTimeout(function () {
      that.setData({ showUndoBar: false })
      that._undoDeletedMsgs = null
      that._undoDeletedIds = null
    }, 5000)

    that._undoDeletedMsgs = deletedMessages
    that._undoDeletedIds = deletedMsgIds
  },

  undoDelete: function () {
    var that = this

    if (that._undoConversationData) {
      that.undoDeleteConversation()
      return
    }

    if (!that._undoDeletedMsgs || !that._undoDeletedIds) {
      wx.showToast({ title: '没有可撤销的删除操作', icon: 'none' })
      return
    }

    var restoredMsgs = that._undoDeletedMsgs
    var restoredIds = that._undoDeletedIds

    if (that._undoTimer) {
      clearTimeout(that._undoTimer)
      that._undoTimer = null
    }

    that.setData({ showUndoBar: false })
    that._undoDeletedMsgs = null
    that._undoDeletedIds = null

    var restoredMessages = that.data.messages.concat(restoredMsgs)
    restoredMessages.sort(function (a, b) {
      return (a.timestamp || 0) - (b.timestamp || 0)
    })

    that.setData({ messages: restoredMessages })
    that.saveToLocalCache()
    that._savedMessageCount = restoredMessages.filter(function (m) {
      return m.id && !m.id.startsWith('welcome_')
    }).length

    callCloudFunction('saveMessages', {
      conversation_id: that.data.currentConversationId,
      messages: restoredMsgs
    }).catch(function () {})

    wx.showToast({ title: '已恢复' + restoredMsgs.length + '条消息', icon: 'success', duration: 2000 })
  },

  undoDeleteConversation: function () {
    var that = this
    var data = that._undoConversationData
    if (!data) return

    if (that._undoConversationTimer) {
      clearTimeout(that._undoConversationTimer)
      that._undoConversationTimer = null
    }

    that.setData({ showUndoBar: false, conversations: data.backupConversations })
    wx.setStorageSync('chat_conversations_cache', data.backupConversations)
    that._undoConversationData = null

    if (data.backupCurrentId === data.convId && data.backupMessages) {
      that.setData({
        currentConversationId: data.convId,
        messages: data.backupMessages
      })
      wx.setStorageSync('currentConversationId', data.convId)
      that.saveToLocalCache()
    }

    callCloudFunction('createConversation', {
      user_id: that.userId,
      title: data.convTitle
    }).catch(function () {})

    wx.showToast({ title: '对话已恢复', icon: 'success', duration: 2000 })
  },

  undoDismissTip: function () {
    if (this._undoTimer) {
      clearTimeout(this._undoTimer)
      this._undoTimer = null
    }
    this.setData({ showUndoBar: false })
    this._undoDeletedMsgs = null
    this._undoDeletedIds = null
  },

  selectAllMessages: function () {
    var allMsgIds = this.data.messages.map(function (m) { return m.id })
    this.setData({ selectedMsgIds: allMsgIds })
  },

  onConversationTap: function (e) {
    var conversationId = e.currentTarget.dataset.id
    if (conversationId) {
      this.switchConversation(conversationId)
    }
  },

  onCreateNewConversation: function () {
    this.createNewConversation()
  }
})