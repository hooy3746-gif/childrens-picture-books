const dbService = require('../../utils/db-service.js');

Page({
  data: {
    storyId: '',
    story: null,
    loading: true,
    storyPages: [],
    currentPageIndex: 0,
    showPageMode: false,
    useAudioSync: false,
    cloudUploadStatus: 'coverplateonnected',
    cloudServerEnabled: true,
    fontSize: 'large',
    playbackSpeed: 1.0,
    voiceStyle: 'standard_female',
    voices: [
      { id: '冰糖', name: '冰糖', desc: '中文女声 - 甜美', emoji: '/assets/icons/1f469.png' },
      { id: '茉莉', name: '茉莉', desc: '中文女声 - 温柔', emoji: '/assets/icons/1f469.png' },
      { id: '苏打', name: '苏打', desc: '中文男声 - 清爽', emoji: '/assets/icons/1f468.png' },
      { id: '白桦', name: '白桦', desc: '中文男声 - 沉稳', emoji: '/assets/icons/1f468.png' },
      { id: 'Mia', name: 'Mia', desc: '英文女声', emoji: '/assets/icons/1f469-200d-1f9b0.png' },
      { id: 'Chloe', name: 'Chloe', desc: '英文女声', emoji: '/assets/icons/1f469-200d-1f9b0.png' },
      { id: 'Milo', name: 'Milo', desc: '英文男声', emoji: '/assets/icons/1f468-200d-1f9b0.png' },
      { id: 'Dean', name: 'Dean', desc: '英文男声', emoji: '/assets/icons/1f468-200d-1f9b0.png' }
    ],
    selectedVoice: '冰糖',
    showVoicePicker: false,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    progress: 0,
    isDragging: false,
    isFavorite: false,
    questions: [],
    showQuiz: false,
    ecoStats: { paperSaved: 0 },
    imageError: false,
    hasSegments: false,
    segments: [],
    imageDescriptions: [],
    pageTitle: '故事详情',
    audioContext: null,
    sampleAudioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3', // 示例音频用于测试
    displayCurrentTime: '00:00', // 格式化后的当前播放时间
    displayDuration: '00:00',    // 格式化后的总时长
    storylineLines: [],              // 故事文字行（滚动阅读）
    storylineIndex: 0,               // 当前朗读到的行
    storylineIntoId: '',             // scroll-into-view 目标
    showStoryline: false,            // 是否显示故事文字层（点封面切换）
    storylineAuto: true
  },

  onLoad: function(options) {
    var storyId = options.id || '';
    this.setData({ storyId: storyId });
    this.initAudio();
    this.loadStory(storyId);
  },

  onShow: function() {
    var serverStatus = wx.getStorageSync('cloudServerEnabled');
    if (serverStatus !== undefined && serverStatus !== null) {
      this.setData({ cloudServerEnabled: serverStatus });
    }
  },

  onUnload: function() {
    this.stopPlay();
    wx.setStorageSync('currentViewedStory', null);
  },

  onGoHome: function() {
    this.stopPlay();
    wx.switchTab({
      url: '/pages/home/index'
    });
  },

  // 初始化音频播放器
  initAudio: function() {
    var that = this;
    try {
      console.log('[语音朗读] 初始化 InnerAudioContext');
      var audioContext = wx.createInnerAudioContext();
      
      // 音频开始播放
      audioContext.onPlay(function() {
        console.log('[语音朗读] 开始播放');
        that.setData({ isPlaying: true });
      });

      // 音频暂停
      audioContext.onPause(function() {
        console.log('[语音朗读] 暂停播放');
        that.setData({ isPlaying: false });
      });

      // 音频停止
      audioContext.onStop(function() {
        console.log('[语音朗读] 停止播放');
        that.setData({ isPlaying: false, currentTime: 0, progress: 0 });
      });

      // 音频播放结束
      audioContext.onEnded(function() {
        console.log('[语音朗读] 播放结束');
        that.setData({ isPlaying: false, currentTime: 0, progress: 0 });
        that.playNextPage();
      });

      // 音频播放错误
      audioContext.onError(function(err) {
        console.error('[语音朗读] 播放错误:', err);
        that.setData({ isPlaying: false });
        wx.showToast({ title: '播放失败', icon: 'none', duration: 2000 });
      });

      // 音频进度更新
      audioContext.onTimeUpdate(function() {
        if (!that.data.isDragging && that.data.isPlaying) {
          var current = Math.floor(audioContext.currentTime);
          var total = Math.floor(audioContext.duration);
          var progress = total > 0 ? Math.floor((current / total) * 100) : that.data.progress;
          
          that.setData({ 
            currentTime: current, 
            duration: total, 
            progress: progress 
          });
          that.updateDisplayTimes(); // 更新显示时间
          that.updateStorylineProgress(current, total); // 故事文字滚动：读到哪滚到哪
        }
      });

      // 音频加载完成
      audioContext.onCanplay(function() {
        var total = Math.floor(audioContext.duration);
        console.log('[语音朗读] 音频加载完成，总时长:', total, '秒');
        if (total > 0) {
          that.setData({ duration: total });
          that.updateDisplayTimes(); // 更新显示时间
          that.updateStorylineProgress(current, total); // 故事文字滚动：读到哪滚到哪
        }
      });

      // 音频加载失败
      audioContext.onWaiting(function() {
        console.log('[语音朗读] 音频缓冲中...');
      });

      this.setData({ audioContext: audioContext });
      console.log('[语音朗读] 音频播放器初始化成功');
    } catch (error) {
      console.error('[语音朗读] 音频播放器初始化失败:', error);
      wx.showToast({ title: '播放器初始化失败', icon: 'none', duration: 2000 });
    }
  },

  // 获取当前页面的文本内容
  getCurrentPageText: function() {
    var that = this;
    var story = this.data.story;
    var showPageMode = this.data.showPageMode;
    var hasSegments = this.data.hasSegments;
    var segments = this.data.segments;
    var storyPages = this.data.storyPages;
    var currentPageIndex = this.data.currentPageIndex;

    if (showPageMode && hasSegments && segments.length > 0) {
      var segment = segments[currentPageIndex];
      return segment ? segment.text || '' : '';
    }

    if (showPageMode && storyPages.length > 0) {
      var page = storyPages[currentPageIndex];
      return page ? page.content || '' : '';
    }

    return story ? story.content || '' : '';
  },

  // 调用TTS合成语音（带云存储缓存）
  synthesizeSpeech: function(text, callback) {
    var that = this;
    var story = this.data.story;
    var userId = wx.getStorageSync('userId') || 'guest';
    
    if (!text || text.trim().length === 0) {
      console.log('[TTS] 文本为空，跳过合成');
      callback(null, null);
      return;
    }

    // 生成缓存 key：使用故事ID + 文本长度 + 前50字哈希 + 音色
    var cacheKey = '';
    if (story && story._id) {
      cacheKey = 'story_' + story._id + '_' + text.length + '_' + that.data.selectedVoice + '_' + text.substring(0, 50).replace(/[^\w]/g, '_');
    } else {
      cacheKey = 'story_text_' + text.length + '_' + that.data.selectedVoice + '_' + text.substring(0, 50).replace(/[^\w]/g, '_');
    }
    
    console.log('[TTS] 开始合成语音，文本长度:', text.length, ', cacheKey:', cacheKey);
    
    // 调用云函数进行TTS合成（带云存储缓存）
    wx.cloud.callFunction({
      name: 'ai-proxy',
      data: {
        action: 'textToAudio',
        data: {
          text: text,
          model: 'mimo-v2.5-tts',
          file_format: 'wav',
          timbre: that.data.selectedVoice,
          cacheKey: cacheKey,
          saveToCloud: true,
          userId: userId
        }
      },
      success: function(res) {
        console.log('[TTS] 云函数返回结果:', JSON.stringify(res.result));
        
        if (res.result && res.result.success && res.result.data) {
          var data = res.result.data;
          var isCached = data.cached || (data.result && data.result.from_cache);
          
          // 优先使用云存储 URL（持久），其次使用临时 URL（3分钟有效）
          var audioUrl = '';
          if (data.status === 'success') {
            if (data.data && data.data.result) {
              audioUrl = data.data.result.audio_file_cloud_url || data.data.result.audio_file_temp_url || '';
            } else if (data.result) {
              audioUrl = data.result.audio_file_cloud_url || data.result.audio_file_temp_url || '';
            }
          }
          
          if (audioUrl && audioUrl.length > 0) {
            console.log('[TTS] 语音合成成功，音频URL:', audioUrl, isCached ? '(缓存命中)' : '(首次合成)');
            
            // 如果是云存储 URL 且故事有 _id，保存到故事的 audio_url 字段
            if (story && story._id && audioUrl.indexOf('cloud://') > -1) {
              that.saveAudioUrlToStory(story._id, audioUrl);
            }
            
            callback(null, audioUrl);
          } else {
            console.error('[TTS] 合成失败: 未找到音频URL, data:', JSON.stringify(data));
            var errorMsg = data.error_message || '合成结果为空';
            callback(new Error(errorMsg), null);
          }
        } else {
          var errorMsg = res.result ? (res.result.error || '语音合成失败') : '云函数调用失败';
          console.error('[TTS] 调用失败:', errorMsg);
          callback(new Error(errorMsg), null);
        }
      },
      fail: function(err) {
        console.error('[TTS] 云函数调用失败:', err);
        callback(new Error('语音合成服务异常：' + (err.errMsg || '未知错误')), null);
      }
    });
  },

  // 保存 TTS 音频 URL 到故事的 audio_url 字段
  saveAudioUrlToStory: function(storyId, cloudFileURL) {
    var that = this;
    console.log('[TTS] 保存音频URL到故事数据库，storyId:', storyId);
    
    var db = wx.cloud.database();
    db.collection('stories').doc(storyId).update({
      data: {
        audio_url: cloudFileURL,
        updated_at: new Date()
      }
    }).then(function(res) {
      console.log('[TTS] 音频URL保存成功:', res);
      // 更新本地数据，下次直接读取
      if (that.data.story) {
        that.setData({
          'story.audio_url': cloudFileURL
        });
      }
    }).catch(function(err) {
      console.warn('[TTS] 保存音频URL失败（不影响播放）:', err);
    });
  },

  // 时间格式化工具函数
  formatTimeUtil: function(seconds) {
    if (!seconds || seconds < 0) return '00:00';
    var mins = Math.floor(seconds / 60);
    var secs = Math.floor(seconds % 60);
    return (mins < 10 ? '0' + mins : mins) + ':' + (secs < 10 ? '0' + secs : secs);
  },

  // 更新显示时间
  updateDisplayTimes: function() {
    var displayCurrent = this.formatTimeUtil(this.data.currentTime);
    var displayDur = this.formatTimeUtil(this.data.duration);
    this.setData({
      displayCurrentTime: displayCurrent,
      displayDuration: displayDur
    });
  },

  // 获取音频URL
  getAudioUrl: function() {
    var story = this.data.story;
    if (story && story.audio_url) {
      return story.audio_url;
    }
    // 如果没有音频URL，使用示例音频
    return this.data.sampleAudioUrl;
  },

  // 开始/继续播放
  startPlay: function(text) {
    var that = this;
    var audioContext = this.data.audioContext;
    
    if (!audioContext) {
      wx.showToast({ title: '播放器未初始化', icon: 'none' });
      return;
    }

    // 如果正在播放，则暂停
    if (this.data.isPlaying) {
      audioContext.pause();
      return;
    }

    // 如果音频已经加载过，直接播放
    if (audioContext.src && audioContext.currentTime > 0 && !this.data.isPlaying) {
      audioContext.play();
      return;
    }

    // 获取要朗读的文本
    var pageText = text || this.getCurrentPageText();
    
    // 检查是否有预录制的音频URL
    var story = this.data.story;
    var audioUrl = story ? (story.audio_url || '') : '';
    
    if (audioUrl && audioUrl.length > 0) {
      // 有预录制音频，直接播放
      console.log('[语音朗读] 使用预录制音频:', audioUrl);
      wx.showLoading({ title: '加载音频...', mask: true });
      
      try {
        audioContext.src = audioUrl;
        audioContext.playbackRate = this.data.playbackSpeed;
        audioContext.play();
        
        setTimeout(function() {
          wx.hideLoading();
        }, 1000);
      } catch (error) {
        wx.hideLoading();
        console.error('[语音朗读] 播放失败:', error);
        wx.showToast({ title: '播放失败', icon: 'none' });
      }
    } else if (pageText && pageText.trim().length > 0) {
      // 没有预录制音频，调用TTS合成语音
      wx.showLoading({ title: '正在合成语音...', mask: true });
      
      console.log('[语音朗读] 准备调用TTS合成语音，文本长度:', pageText.length);
      
      this.synthesizeSpeech(pageText, function(err, synthesizedUrl) {
        wx.hideLoading();
        
        if (err) {
          console.error('[语音朗读] TTS合成失败:', err);
          wx.showToast({ title: '语音合成失败', icon: 'none', duration: 2000 });
          return;
        }
        
        if (!synthesizedUrl) {
          console.log('[语音朗读] TTS合成结果为空');
          return;
        }
        
        try {
          audioContext.src = synthesizedUrl;
          audioContext.playbackRate = that.data.playbackSpeed;
          audioContext.play();
          console.log('[语音朗读] 开始播放TTS语音');
        } catch (error) {
          console.error('[语音朗读] TTS播放失败:', error);
          wx.showToast({ title: '播放失败', icon: 'none' });
        }
      });
    } else {
      wx.showToast({ title: '没有可朗读的内容', icon: 'none' });
    }
  },

  // 切换播放/暂停
  togglePlay: function() {
    var audioContext = this.data.audioContext;
    if (!audioContext) {
      wx.showToast({ title: '播放器未初始化', icon: 'none' });
      return;
    }

    if (this.data.isPlaying) {
      audioContext.pause();
    } else {
      this.startPlay();
    }
  },

  // 暂停播放
  pausePlay: function() {
    var audioContext = this.data.audioContext;
    if (audioContext) {
      audioContext.pause();
    }
  },

  // 停止播放
  stopPlay: function() {
    var audioContext = this.data.audioContext;
    if (audioContext) {
      audioContext.stop();
    }
  },

  // 播放下一页
  playNextPage: function() {
    var that = this;
    var maxIndex = this.data.hasSegments ? this.data.segments.length - 1 : this.data.storyPages.length - 1;
    
    if (this.data.currentPageIndex < maxIndex) {
      this.setData({ currentPageIndex: this.data.currentPageIndex + 1 });
      this.syncStorylineToPage();
      setTimeout(function() {
        that.startPlay();
      }, 500);
    } else {
      // 已到达最后一页，完成阅读
      console.log('[故事详情] 到达最后一页，完成阅读，开始更新环保统计');
      this.handleReadingComplete();
    }
  },

  // 处理阅读完成
  handleReadingComplete: function() {
    var that = this;
    var userId = wx.getStorageSync('userId');
    var storyId = this.data.storyId;

    if (!userId || !storyId) {
      console.log('[故事详情] 缺少用户ID或故事ID，跳过环保统计');
      return;
    }

    console.log('[故事详情] 调用环保统计，用户ID:', userId, '故事ID:', storyId);

    dbService.incrementEcoStats(userId, storyId).then(function(result) {
      console.log('[故事详情] 环保统计结果:', result);

      if (result && result.success) {
        if (result.alreadyCounted) {
          console.log('[故事详情] 此故事今天已记录过');
        } else {
          console.log('[故事详情] 环保统计更新成功');
          
          if (result.newTrees && result.newTrees > 0) {
            wx.showModal({
              title: ' 恭喜',
              content: '阅读完成！您已新增一棵树木！感谢您对环保的贡献！',
              showCancel: false,
              confirmText: '好的'
            });
          } else if (result.message) {
            wx.showToast({
              title: result.message,
              icon: 'success',
              duration: 2000
            });
          }
        }
      } else {
        console.warn('[故事详情] 环保统计更新失败');
      }
    }).catch(function(error) {
      console.error('[故事详情] 环保统计调用失败:', error);
    });
  },

  // 改变音色
  changeVoiceStyle: function(e) {
    var style = e.currentTarget.dataset.style;
    this.setData({ voiceStyle: style });
    if (this.data.isPlaying) {
      this.stopPlay();
      setTimeout(function() {
        that.startPlay();
      }, 300);
    }
  },

  // 切换音色选择器显示
  toggleVoicePicker: function() {
    this.setData({ showVoicePicker: !this.data.showVoicePicker });
  },

  // 选择音色
  selectVoice: function(e) {
    var voiceId = e.currentTarget.dataset.voice;
    if (voiceId === this.data.selectedVoice) {
      this.setData({ showVoicePicker: false });
      return;
    }
    var that = this;
    this.setData({
      selectedVoice: voiceId,
      showVoicePicker: false
    });
    wx.showToast({
      title: '已切换音色: ' + voiceId,
      icon: 'none',
      duration: 1500
    });
    if (this.data.isPlaying) {
      this.stopPlay();
      setTimeout(function() {
        that.startPlay();
      }, 500);
    }
  },

  // 改变语速
  changePlaybackSpeed: function(e) {
    var speed = parseFloat(e.currentTarget.dataset.speed);
    this.setData({ playbackSpeed: speed });
    
    var audioContext = this.data.audioContext;
    if (audioContext) {
      audioContext.playbackRate = speed;
    }
  },

  // 进度条拖拽中
  onProgressChanging: function(e) {
    var value = e.detail.value;
    var totalDuration = this.data.duration > 0 ? this.data.duration : 60; // 默认60秒
    var targetTime = (value / 100) * totalDuration;
    
    this.setData({ 
      isDragging: true,
      progress: value, 
      currentTime: Math.floor(targetTime) 
    });
    this.updateDisplayTimes(); // 更新显示时间
  },

  // 进度条拖拽结束（完成）
  onProgressChanged: function(e) {
    var value = e.detail.value;
    var audioContext = this.data.audioContext;
    var totalDuration = this.data.duration > 0 ? this.data.duration : 60; // 默认60秒
    
    // 计算目标播放时间，确保在有效范围内
    var targetTime = (value / 100) * totalDuration;
    targetTime = Math.max(0, Math.min(targetTime, totalDuration)); // 限制在0到duration之间
    
    console.log('[语音朗读] 拖动进度条，目标时间:', targetTime, '秒, 当前duration:', totalDuration, '秒');
    
    if (audioContext && totalDuration > 0) {
      // 确保seek操作执行
      try {
        audioContext.seek(targetTime);
        console.log('[语音朗读] 执行seek，目标位置:', targetTime);
      } catch (seekErr) {
        console.error('[语音朗读] seek失败:', seekErr);
      }
    } else {
      console.warn('[语音朗读] 无法执行seek：audioContext无效或duration未获取');
    }
    
    this.setData({ 
      isDragging: false, 
      progress: value, 
      currentTime: Math.floor(targetTime) 
    });
    this.updateDisplayTimes(); // 更新显示时间
  },

  togglePageMode: function() {
    this.stopPlay();
    this.setData({ showPageMode: !this.data.showPageMode });
  },

  setManualMode: function() {
    this.setData({ useAudioSync: false });
  },

  setAudioSyncMode: function() {
    this.setData({ useAudioSync: true });
  },

  prevPage: function() {
    this.stopPlay();
    if (this.data.currentPageIndex > 0) {
      this.setData({ currentPageIndex: this.data.currentPageIndex - 1 });
      this.syncStorylineToPage();
    }
  },

  nextPage: function() {
    this.stopPlay();
    var maxIndex = this.data.hasSegments ? this.data.segments.length - 1 : this.data.storyPages.length - 1;
    if (this.data.currentPageIndex < maxIndex) {
      this.setData({ currentPageIndex: this.data.currentPageIndex + 1 });
      this.syncStorylineToPage();
    }
  },

  onSwiperChange: function(e) {
    var newIndex = e.detail.current;
    var oldIndex = this.data.currentPageIndex;
    this.setData({ currentPageIndex: newIndex });
    this.syncStorylineToPage();
    if (this.data.isPlaying && newIndex !== oldIndex) {
      this.stopPlay();
      var that = this;
      setTimeout(function() {
        that.startPlay();
      }, 300);
    }
  },

  handleInteractiveStory: function() {
    this.stopPlay();
    wx.navigateTo({ url: '/pages/branch-story/index?id=' + this.data.storyId });
  },

  handleInviteRecording: function() {
    this.stopPlay();
    wx.navigateTo({ url: '/pages/family-voice-invite/index?storyId=' + this.data.storyId + '&storyTitle=' + encodeURIComponent(this.data.story ? this.data.story.title : '') });
  },

  handleReport: function() {
    var that = this;
    wx.showModal({
      title: '举报内容',
      content: '如果您发现此故事包含不适当内容，请选择举报原因。我们会尽快处理您的举报。',
      confirmText: '前往反馈',
      cancelText: '取消',
      success: function(res) {
        if (res.confirm) {
          wx.navigateTo({ url: '/pages/feedback/index?type=report&storyId=' + that.data.storyId });
        }
      }
    });
  },

  handleCloudUpload: function() {
    var that = this;
    var status = this.data.cloudUploadStatus;
    if (status === 'connected') {
      this.setData({ cloudUploadStatus: 'coverplateonnected' });
      wx.setStorageSync('globalCloudUploadStatus', 'coverplateonnected');
      wx.showToast({ title: '已断开连接', icon: 'none', duration: 1500 });
      return;
    }
    if (status === 'failed') {
      this.setData({ cloudUploadStatus: 'coverplateonnected' });
      return;
    }
    this.setData({ cloudUploadStatus: 'connecting' });
    wx.showToast({ title: '正在连接...', icon: 'loading', duration: 2000 });
    setTimeout(function() {
      that.setData({ cloudUploadStatus: 'connected' });
      wx.setStorageSync('globalCloudUploadStatus', 'connected');
      wx.showToast({ title: '上传成功', icon: 'success', duration: 2000 });
    }, 2500);
  },

  // ================= 故事文字式滚动（全屏播放器风格） =================
  splitStorylineSentences: function(text) {
    var out = [];
    if (!text) return out;
    var buf = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      buf += ch;
      var isEnd = '。！？!?…'.indexOf(ch) >= 0 || ch === '\n';
      var soft = ('，,、；;：:'.indexOf(ch) >= 0) && buf.length >= 28;
      if (isEnd || soft) {
        var s = buf.replace(/\s+/g, '').trim();
        if (s) out.push(s);
        buf = '';
      }
    }
    var rest = buf.replace(/\s+/g, '').trim();
    if (rest) out.push(rest);
    return out;
  },

  buildStorylineLines: function() {
    var that = this;
    var d = this.data;
    var lines = [];
    if (d.hasSegments && d.segments && d.segments.length) {
      for (var i = 0; i < d.segments.length; i++) {
        var seg = d.segments[i];
        var parts = that.splitStorylineSentences(seg.text || '');
        if (!parts.length) parts = [seg.name || ('第' + (i + 1) + '段')];
        for (var j = 0; j < parts.length; j++) {
          lines.push({ id: 'storyline-' + lines.length, text: parts[j], segIndex: i, weight: Math.max(4, parts[j].length) });
        }
      }
    } else {
      var content = (d.story && d.story.content) || '';
      var parts2 = that.splitStorylineSentences(content);
      for (var k = 0; k < parts2.length; k++) {
        lines.push({ id: 'storyline-' + k, text: parts2[k], segIndex: 0, weight: Math.max(4, parts2[k].length) });
      }
    }
    that.setData({
      storylineLines: lines,
      storylineIndex: 0,
      storylineIntoId: lines.length ? lines[0].id : ''
    });
  },

  syncStorylineToPage: function() {
    var lines = this.data.storylineLines || [];
    if (!lines.length) return;
    var seg = this.data.currentPageIndex || 0;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].segIndex === seg) {
        this.setData({ storylineIndex: i, storylineIntoId: lines[i].id });
        return;
      }
    }
  },

  updateStorylineProgress: function(current, total) {
    if (!total || total <= 0) return;
    var lines = this.data.storylineLines || [];
    if (!lines.length) return;
    var seg = this.data.currentPageIndex || 0;
    var idxs = [];
    var totalW = 0;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].segIndex === seg) { idxs.push(i); totalW += lines[i].weight; }
    }
    if (!idxs.length || totalW <= 0) return;
    var p = Math.max(0, Math.min(0.999, current / total));
    var acc = 0, pick = idxs[idxs.length - 1];
    for (var k = 0; k < idxs.length; k++) {
      acc += lines[idxs[k]].weight;
      if (p <= acc / totalW) { pick = idxs[k]; break; }
    }
    if (pick !== this.data.storylineIndex) {
      this.setData({ storylineIndex: pick, storylineIntoId: lines[pick].id });
    }
  },

  // 点封面 <-> 故事文字 切换
  toggleStoryline: function() {
    this.setData({ showStoryline: !this.data.showStoryline });
  },

  onStorylineTap: function(e) {
    var idx = parseInt(e.currentTarget.dataset.index, 10);
    var lines = this.data.storylineLines || [];
    if (isNaN(idx) || !lines[idx]) return;
    var patch = { storylineIndex: idx, storylineIntoId: lines[idx].id };
    if (lines[idx].segIndex !== this.data.currentPageIndex) {
      patch.currentPageIndex = lines[idx].segIndex;
    }
    this.setData(patch);
  },
  loadStory: function(storyId) {
    var that = this;
    if (!storyId) return;
    this.setData({ loading: true, imageError: false });

    var timeoutId = setTimeout(function() {
      if (that.data.loading) {
        console.warn('[故事详情] 加载超时');
        that.setData({ loading: false, story: null });
        wx.showToast({ title: '加载超时，请重试', icon: 'none' });
      }
    }, 15000);

    dbService.getStoryById(storyId, function(err, data) {
      clearTimeout(timeoutId);
      if (err || !data) {
        wx.showToast({ title: '故事不存在', icon: 'none' });
        setTimeout(function() { wx.navigateBack(); }, 1500);
        that.setData({ loading: false });
        return;
      }

      var segments = data.segments || [];
      var imageDescriptions = data.imageDescriptions || [];
      var hasSegments = segments.length > 0;

      console.log('[故事详情] segments:', segments);
      console.log('[故事详情] imageDescriptions:', imageDescriptions);
      console.log('[故事详情] hasSegments:', hasSegments);
      console.log('[故事详情] audio_url:', data.audio_url);

      if (hasSegments) {
        var pages = [];
        for (var i = 0; i < segments.length; i++) {
          pages.push({
            index: i + 1,
            name: segments[i].name || '第' + (i + 1) + '段',
            content: segments[i].text || '',
            imageDescription: imageDescriptions[i] || ''
          });
        }
        that.setData({
          story: data,
          storyPages: pages,
          currentPageIndex: 0,
          segments: segments,
          imageDescriptions: imageDescriptions,
          hasSegments: hasSegments,
          loading: false,
          pageTitle: '故事详情'
        });
      } else {
        that.setData({
          story: data,
          hasSegments: false,
          loading: false,
          pageTitle: '故事详情'
        });
      }

      that.buildStorylineLines();
      wx.setNavigationBarTitle({ title: '故事详情' });
    });
  }
});
