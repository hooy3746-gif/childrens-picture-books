/**
 * 绘本动画视频 —— Agnes Video 2.5 Flash（拼接模式）
 *
 * 拼接模式说明：
 *  1. 用户选择想生成的总时长（4-60 秒）；
 *  2. 按 agnes-video-2.5-flash 单段限制（seconds 4-12）把总时长拆成多个镜头；
 *  3. 每个镜头提交一个视频任务（可用绘本插画 / 上传的图片作为「图片引导」→ reference 模式）；
 *  4. 全部完成后按镜头顺序自动连续播放，就是「拼接」后的绘本动画；
 *  5. 结果可保存到绘本，在绘本详情里回看。
 */
const wcodeApi = require('../../utils/wcode-api.js');
const dbService = require('../../utils/db-service.js');

const VIDEO_CAMERA_MOTIONS = [
  '镜头缓缓推近，画面主体有自然的细微动作',
  '镜头从左向右平滑横移，展现更多环境细节',
  '镜头缓缓拉远，呈现完整温馨的场景',
  '镜头轻轻上摇，从角色过渡到明亮的环境',
  '镜头缓慢环绕主体，光影柔和流动',
  '镜头微微下降并聚焦角色表情，气氛温暖'
];

Page({
  data: {
    bookId: '',
    books: [],
    selectedBook: null,
    pages: [],
    pageIndex: 0,

    guideSource: 'book', // 'book' 绘本插画 | 'custom' 上传图片
    customImagePath: '',
    customImageCloudId: '',
    uploading: false,

    durationOptions: [8, 12, 16, 20, 24, 30],
    totalSeconds: 12,
    segmentPlan: [],
    planText: '',

    aspectRatioOptions: ['16:9', '9:16', '1:1'],
    aspectRatioIndex: 0,

    extraPrompt: '',

    generating: false,
    segments: [],
    doneCount: 0,

    clips: [],
    currentClip: 0,
    savedTip: '',
    errorMessage: ''
  },

  onLoad(options) {
    const bookId = (options && options.bookId) || (options && options.id) || '';
    this.setData({ bookId: bookId });
    this.updatePlan(this.data.totalSeconds);

    if (bookId) {
      this.loadBook(bookId);
    } else {
      this.loadUserBooks();
    }
  },

  onUnload() {
    if (this._pollTimer) {
      clearTimeout(this._pollTimer);
      this._pollTimer = null;
    }
  },

  /* ==================== 数据加载 ==================== */

  loadBook(bookId) {
    const that = this;
    dbService.getPictureBookById(bookId).then(function(book) {
      if (book) {
        that.applyBook(book);
      } else {
        that.setData({ errorMessage: '没有找到这本绘本，请返回重试' });
      }
    }).catch(function(error) {
      console.error('[绘本视频] 加载绘本失败:', error);
      that.setData({ errorMessage: '绘本加载失败，请稍后重试' });
    });
  },

  loadUserBooks() {
    const that = this;
    const userId = wx.getStorageSync('userId') || wx.getStorageSync('openid');
    if (!userId) {
      that.setData({ errorMessage: '请先登录，再来制作绘本视频哦' });
      return;
    }
    dbService.getUserPictureBooks(userId).then(function(books) {
      const list = (books || []).filter(function(item) {
        return item && item.pages && item.pages.length > 0;
      });
      that.setData({ books: list });
      if (list.length > 0) {
        that.applyBook(list[0]);
      } else {
        that.setData({ errorMessage: '还没有绘本，先去生成一本绘本吧' });
      }
    }).catch(function(error) {
      console.error('[绘本视频] 加载绘本列表失败:', error);
      that.setData({ errorMessage: '绘本列表加载失败，请稍后重试' });
    });
  },

  applyBook(book) {
    const pages = (book.pages || []).map(function(page) {
      return {
        imageUrl: page.imageUrl || page.image_url || '',
        text: page.text || page.storyText || page.content || ''
      };
    });
    this.setData({
      selectedBook: book,
      bookId: book.id || book._id || this.data.bookId,
      pages: pages,
      pageIndex: 0,
      clips: [],
      segments: [],
      savedTip: '',
      errorMessage: ''
    });
  },

  /* ==================== 交互 ==================== */

  handleSelectBook(e) {
    const index = Number(e.currentTarget.dataset.index);
    const book = this.data.books[index];
    if (book) {
      this.applyBook(book);
    }
  },

  handleSelectPage(e) {
    this.setData({ pageIndex: Number(e.currentTarget.dataset.index) || 0 });
  },

  onSwitchGuideSource(e) {
    this.setData({ guideSource: e.currentTarget.dataset.source || 'book' });
  },

  handleChooseCustomImage() {
    const that = this;
    if (that.data.uploading) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: function(res) {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file) return;
        that.setData({ customImagePath: file.tempFilePath, customImageCloudId: '' });
        that.uploadCustomImage(file.tempFilePath);
      }
    });
  },

  uploadCustomImage(tempFilePath) {
    const that = this;
    that.setData({ uploading: true });
    wx.showLoading({ title: '上传图片中...', mask: true });

    const cloudPath = 'video-guide-images/' + Date.now() + '_' + Math.floor(Math.random() * 1000) + '.jpg';
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: tempFilePath,
      success: function(res) {
        wx.hideLoading();
        that.setData({ uploading: false, customImageCloudId: res.fileID });
        console.log('[绘本视频] 引导图片上传成功:', res.fileID);
      },
      fail: function(err) {
        wx.hideLoading();
        that.setData({ uploading: false, customImagePath: '', customImageCloudId: '', errorMessage: '引导图片上传失败，请重试' });
        console.error('[绘本视频] 引导图片上传失败:', err);
      }
    });
  },

  handleRemoveCustomImage() {
    this.setData({ customImagePath: '', customImageCloudId: '' });
  },

  onInputExtraPrompt(e) {
    this.setData({ extraPrompt: e.detail.value });
  },

  handleSelectDuration(e) {
    const seconds = Number(e.currentTarget.dataset.seconds) || 8;
    this.setData({ totalSeconds: seconds });
    this.updatePlan(seconds);
  },

  onDurationChange(e) {
    const seconds = Number(e.detail.value) || 8;
    this.setData({ totalSeconds: seconds });
    this.updatePlan(seconds);
  },

  handleSelectAspectRatio(e) {
    this.setData({ aspectRatioIndex: Number(e.currentTarget.dataset.index) || 0 });
  },

  /**
   * 根据总时长计算镜头拆分方案（与云端 planVideoSegments 一致）
   */
  updatePlan(totalSeconds) {
    const plan = wcodeApi.planVideoSegments(totalSeconds);
    const total = plan.reduce(function(sum, item) { return sum + item; }, 0);
    const planText = plan.length > 1
      ? '共 ' + plan.length + ' 个镜头：' + plan.map(function(s) { return s + ' 秒'; }).join(' + ') + ' = ' + total + ' 秒，生成后自动拼接连播'
      : '共 1 个镜头：' + total + ' 秒';
    this.setData({ segmentPlan: plan, planText: planText, totalSeconds: total });
  },

  /* ==================== 生成 ==================== */

  getGuideForSegment(index) {
    const data = this.data;
    if (data.guideSource === 'custom') {
      return data.customImageCloudId || '';
    }
    if (data.pages.length === 0) return '';
    const page = data.pages[index % data.pages.length];
    return (page && page.imageUrl) || '';
  },

  buildSegmentPrompt(index) {
    const data = this.data;
    const page = data.pages.length > 0 ? data.pages[index % data.pages.length] : null;
    const pageText = (page && page.text) ? String(page.text).replace(/\s+/g, ' ').substring(0, 120) : '';
    const motion = VIDEO_CAMERA_MOTIONS[index % VIDEO_CAMERA_MOTIONS.length];
    const extra = (data.extraPrompt || '').trim();
    const hasGuide = !!this.getGuideForSegment(index);

    let prompt;
    if (hasGuide) {
      prompt = '以 <Picture 1> 中的画面、角色和儿童绘本画风为参考，' + (pageText ? '' + pageText + ' ' : '') + motion + '。画面稳定连贯，色彩温暖柔和，适合 3-8 岁儿童观看的绘本动画。'
    } else {
      prompt = '儿童绘本动画风格：' + (pageText || '可爱的小主角在温馨的绘本世界里冒险') + '。' + motion + '。色彩温暖柔和，画面稳定连贯。'
    }
    if (extra) {
      prompt += ' 补充要求：' + extra
    }
    return prompt
  },

  updateSegment(index, patch) {
    const segments = this.data.segments.slice();
    if (!segments[index]) return;
    segments[index] = Object.assign({}, segments[index], patch);
    const doneCount = segments.filter(function(s) { return s.status === 'done'; }).length;
    this.setData({ segments: segments, doneCount: doneCount });
  },

  handleGenerate() {
    const that = this;

    if (that.data.generating) return;

    if (that.data.pages.length === 0 && !that.data.customImageCloudId) {
      wx.showToast({ title: '还没有可用的画面，请先选择绘本或上传图片', icon: 'none' });
      return;
    }

    if (that.data.guideSource === 'custom' && !that.data.customImageCloudId) {
      wx.showToast({ title: that.data.customImagePath ? '图片还在上传，请稍候' : '请先上传一张引导图片', icon: 'none' });
      return;
    }

    const plan = that.data.segmentPlan;
    const aspectRatio = that.data.aspectRatioOptions[that.data.aspectRatioIndex] || '16:9';

    const segments = plan.map(function(seconds, index) {
      return {
        index: index,
        seconds: seconds,
        status: 'pending',
        statusText: '排队中',
        progress: 0,
        videoId: '',
        url: '',
        error: ''
      };
    });

    that.setData({
      generating: true,
      segments: segments,
      clips: [],
      currentClip: 0,
      doneCount: 0,
      savedTip: '',
      errorMessage: '',
      aspectRatio: aspectRatio
    });

    wx.showLoading({ title: '正在创建视频任务...', mask: true });

    // 顺序提交任务，避免同一时刻请求过多
    let chain = Promise.resolve();
    plan.forEach(function(seconds, index) {
      chain = chain.then(function() {
        return that.createSegmentTask(index);
      });
    });
    chain.then(function() {
      wx.hideLoading();
      that.pollAll();
    }).catch(function(error) {
      wx.hideLoading();
      console.error('[绘本视频] 创建任务异常:', error);
      that.setData({ generating: false, errorMessage: error.message || '视频任务创建失败' });
    });
  },

  createSegmentTask(index) {
    const that = this
    const seg = that.data.segments[index]
    if (!seg) return Promise.resolve()

    const guide = that.getGuideForSegment(index)
    const prompt = that.buildSegmentPrompt(index)
    const aspectRatio = that.data.aspectRatioOptions[that.data.aspectRatioIndex] || '16:9'

    that.updateSegment(index, { status: 'creating', statusText: '创建任务中' })

    const params = {
      prompt: prompt,
      seconds: seg.seconds,
      mode: guide ? 'reference' : 'text',
      aspectRatio: aspectRatio,
      metadata: {
        assetType: 'picture-book-video',
        bookId: that.data.bookId || '',
        segmentIndex: index
      }
    }

    if (guide) {
      params.images = [guide]
    }

    return wcodeApi.createVideoTask(params).then(function(result) {
      if (!result.success) {
        that.updateSegment(index, { status: 'failed', statusText: '创建失败', error: result.error || '任务创建失败' })
        return
      }
      that.updateSegment(index, {
        status: 'generating',
        statusText: '生成中',
        videoId: result.data.video_id || '',
        progress: 2
      })
      console.log('[绘本视频] 任务创建成功:', index, result.data.video_id)
    }).catch(function(error) {
      that.updateSegment(index, { status: 'failed', statusText: '创建失败', error: error.message || '任务创建失败' })
    })
  },

  /**
   * 轮询所有进行中的任务（每 4 秒一次；云端对同一任务 5 秒内只向 Agnes 查询一次，避免 429）
   */
  pollAll() {
    const that = this
    const active = that.data.segments.filter(function(s) { return s.status === 'generating' && s.videoId })

    if (active.length === 0) {
      that.finishGeneration()
      return
    }

    active.forEach(function(seg) {
      wcodeApi.queryVideoTask(seg.videoId).then(function(result) {
        if (!result || !result.success) {
          // 查询失败不直接判失败，等下一轮再试
          return
        }
        const data = result.data || {}
        if (data.status === 'completed' && data.url) {
          that.updateSegment(seg.index, { status: 'done', statusText: '已完成', progress: 100, url: data.url })
        } else if (data.status === 'failed') {
          that.updateSegment(seg.index, { status: 'failed', statusText: '生成失败', error: '视频生成失败' })
        } else {
          const progress = Math.max(seg.progress || 0, data.progress || 0, 2)
          that.updateSegment(seg.index, { progress: progress })
        }
      })
    })

    that._pollTimer = setTimeout(function() {
      that.pollAll()
    }, 4000)
  },

  finishGeneration() {
    const that = this
    const clips = that.data.segments
      .filter(function(s) { return s.status === 'done' && s.url })
      .map(function(s) { return { url: s.url, seconds: s.seconds, videoId: s.videoId } })

    const failedCount = that.data.segments.filter(function(s) { return s.status === 'failed'; }).length

    that.setData({ generating: false, clips: clips, currentClip: 0, doneCount: clips.length })

    if (clips.length > 0) {
      wx.showToast({ title: '视频生成完成 🎉', icon: 'success' })
      that.playFrom(0)
      that.saveVideoToBook(clips)
      if (failedCount > 0) {
        that.setData({ errorMessage: '有 ' + failedCount + ' 个镜头生成失败，已为你拼接成功的 ' + clips.length + ' 个镜头' })
      }
    } else {
      that.setData({ errorMessage: '视频生成失败，请稍后重试' })
    }
  },

  playFrom(index) {
    const that = this
    that.setData({ currentClip: index }, function() {
      const ctx = wx.createVideoContext('bookVideo', that)
      if (ctx && ctx.play) ctx.play()
    })
  },

  onClipEnded() {
    const that = this
    const next = that.data.currentClip + 1
    if (next < that.data.clips.length) {
      // 拼接播放：当前镜头播完自动接下一个镜头
      that.playFrom(next)
    }
  },

  handleSelectClip(e) {
    this.playFrom(Number(e.currentTarget.dataset.index) || 0)
  },

  handleReplay() {
    this.playFrom(0)
  },

  saveVideoToBook(clips) {
    const that = this
    const book = that.data.selectedBook
    if (!book) return
    const bookId = book.id || book._id || that.data.bookId
    if (!bookId) return

    dbService.updatePictureBookVideo(bookId, {
      video_urls: clips.map(function(c) { return c.url }),
      video_segment_seconds: clips.map(function(c) { return c.seconds }),
      video_seconds: clips.reduce(function(sum, c) { return sum + (Number(c.seconds) || 0) }, 0),
      video_aspect_ratio: that.data.aspectRatioOptions[that.data.aspectRatioIndex] || '16:9',
      video_updated_at: new Date()
    }).then(function() {
      that.setData({ savedTip: '已保存到绘本，可在绘本详情里随时回看 🎬' })
    }).catch(function(error) {
      console.warn('[绘本视频] 保存到绘本失败:', error)
      that.setData({ savedTip: '视频已生成，但保存到绘本失败，可截图保留链接' })
    })
  },

  handleSaveVideo() {
    const that = this
    if (that.data.clips.length === 0) return
    that.saveVideoToBook(that.data.clips)
  }
});
