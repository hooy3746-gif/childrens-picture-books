/**
 * AI 创意画板 —— 文生图 / 图生图（Agnes Image 2.5 Flash）
 * 支持：提示词 AI 润色（agnes-3.0-flash）、比例/清晰度选择、上传参考图做图生图、保存到相册
 */
const wcodeApi = require('../../utils/wcode-api.js');

Page({
  data: {
    mode: 'text', // 'text' 文生图 | 'image' 图生图
    prompt: '',
    optimizedPrompt: '',
    optimizing: false,
    optimizingTip: '',

    refImage: '',
    refImageCloudId: '',
    uploading: false,

    ratios: [
      { value: '1:1', label: '1:1', sub: '头像' },
      { value: '3:4', label: '3:4', sub: '竖图' },
      { value: '4:3', label: '4:3', sub: '横图' },
      { value: '16:9', label: '16:9', sub: '宽屏' },
      { value: '9:16', label: '9:16', sub: '长图' },
      { value: '2:3', label: '2:3', sub: '海报' }
    ],
    ratioIndex: 0,
    sizes: ['1K', '2K'],
    sizeIndex: 0,

    ideas: [
      '森林里的小狐狸在看萤火虫',
      '月亮上的小兔子在荡秋千',
      '小火车穿过彩虹桥',
      '小恐龙在海底探险',
      '下雪的小镇和暖暖的灯光'
    ],

    generating: false,
    generatingStatus: '',
    resultImages: [],
    resultPrompt: '',
    errorMessage: '',
    savedTip: ''
  },

  onLoad(options) {
    if (options && options.prompt) {
      this.setData({ prompt: decodeURIComponent(options.prompt) });
    }
  },

  /* -------------------- 输入 -------------------- */

  onInputPrompt(e) {
    this.setData({ prompt: e.detail.value, optimizedPrompt: '' });
  },

  onChooseIdea(e) {
    const text = e.currentTarget.dataset.idea || '';
    this.setData({ prompt: text, optimizedPrompt: '' });
  },

  onSwitchMode(e) {
    const mode = e.currentTarget.dataset.mode;
    if (mode === this.data.mode) return;
    this.setData({ mode: mode, errorMessage: '', resultImages: [] });
  },

  onSelectRatio(e) {
    this.setData({ ratioIndex: Number(e.currentTarget.dataset.index) || 0 });
  },

  onSelectSize(e) {
    this.setData({ sizeIndex: Number(e.currentTarget.dataset.index) || 0 });
  },

  /* -------------------- 参考图片（图生图） -------------------- */

  handleChooseRefImage() {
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
        that.setData({ refImage: file.tempFilePath, refImageCloudId: '', errorMessage: '' });
        that.uploadRefImage(file.tempFilePath);
      }
    });
  },

  uploadRefImage(tempFilePath) {
    const that = this;
    that.setData({ uploading: true });
    wx.showLoading({ title: '上传参考图...', mask: true });

    const cloudPath = 'ai-drawing-refs/' + Date.now() + '_' + Math.floor(Math.random() * 1000) + '.jpg';
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: tempFilePath,
      success: function(res) {
        wx.hideLoading();
        that.setData({ uploading: false, refImageCloudId: res.fileID });
        console.log('[AI画板] 参考图上传成功:', res.fileID);
      },
      fail: function(err) {
        wx.hideLoading();
        that.setData({ uploading: false, refImage: '', refImageCloudId: '', errorMessage: '参考图上传失败，请重试' });
        console.error('[AI画板] 参考图上传失败:', err);
      }
    });
  },

  handleRemoveRefImage() {
    this.setData({ refImage: '', refImageCloudId: '' });
  },

  /* -------------------- 提示词优化（agnes-3.0-flash） -------------------- */

  handleOptimizePrompt() {
    const that = this;
    const prompt = (that.data.prompt || '').trim();
    if (!prompt) {
      wx.showToast({ title: '先写一句画面描述吧', icon: 'none' });
      return;
    }
    if (that.data.optimizing) return;

    that.setData({ optimizing: true, optimizingTip: 'AI 正在润色提示词...' });

    wcodeApi.optimizeImagePrompt({
      prompt: prompt,
      mode: that.data.mode === 'image' ? 'img2img' : 'text2img',
      context: '面向 3-8 岁儿童绘本，请把提示词补充得更完整、更有画面感'
    }).then(function(res) {
      that.setData({
        optimizing: false,
        optimizingTip: '',
        optimizedPrompt: res.prompt || prompt
      });
      wx.showToast({ title: res.optimized ? '提示词已优化' : '已使用原提示词', icon: 'none' });
    }).catch(function() {
      that.setData({ optimizing: false, optimizingTip: '' });
    });
  },

  /* -------------------- 生成 -------------------- */

  handleGenerate() {
    const that = this;

    if (that.data.generating) return;

    const rawPrompt = (that.data.prompt || '').trim();
    if (!rawPrompt) {
      wx.showToast({ title: '请先描述你想画的画面', icon: 'none' });
      return;
    }

    if (that.data.mode === 'image' && !that.data.refImageCloudId) {
      wx.showToast({ title: that.data.refImage ? '参考图还在上传，请稍候' : '图生图请先上传一张参考图片', icon: 'none' });
      return;
    }

    that.setData({
      generating: true,
      generatingStatus: 'AI 正在构思画面...',
      errorMessage: '',
      resultImages: [],
      resultPrompt: '',
      savedTip: ''
    });

    const ratio = that.data.ratios[that.data.ratioIndex] ? that.data.ratios[that.data.ratioIndex].value : '1:1';
    const size = that.data.sizes[that.data.sizeIndex] || '1K';
    const isImg2Img = that.data.mode === 'image';

    // 1) 先优化提示词：没有手动润色过时，自动润色一次（失败则使用原提示词）
    const promptPromise = that.data.optimizedPrompt
      ? Promise.resolve({ prompt: that.data.optimizedPrompt })
      : wcodeApi.optimizeImagePrompt({
          prompt: rawPrompt,
          mode: isImg2Img ? 'img2img' : 'text2img',
          context: '面向 3-8 岁儿童绘本，请把提示词补充得更完整、更有画面感'
        }).then(function(res) {
          return { prompt: res.prompt || rawPrompt };
        });

    promptPromise.then(function(res) {
      const finalPrompt = res.prompt || rawPrompt;
      that.setData({ optimizedPrompt: finalPrompt, generatingStatus: 'AI 正在画画，请稍等片刻...' });

      // 2) 调用 Agnes Image 2.5 Flash：有参考图 → 图生图；无参考图 → 文生图
      return wcodeApi.generateImage({
        prompt: finalPrompt,
        ratio: ratio,
        size: size,
        imageUrls: isImg2Img ? [that.data.refImageCloudId] : [],
        metadata: {
          assetType: isImg2Img ? 'ai-drawing-img2img' : 'ai-drawing-text2img',
          ratio: ratio,
          size: size
        }
      });
    }).then(function(result) {
      if (!result || !result.success) {
        throw new Error((result && result.error) || '生成失败，请稍后重试');
      }
      const images = result.allImageUrls && result.allImageUrls.length > 0
        ? result.allImageUrls
        : [result.imageUrl || result.qVersionUrl];

      that.setData({
        generating: false,
        generatingStatus: '',
        resultImages: images.filter(Boolean),
        resultPrompt: that.data.optimizedPrompt
      });
      wx.showToast({ title: '画好啦！', icon: 'success' });
    }).catch(function(error) {
      console.error('[AI画板] 生成失败:', error);
      that.setData({
        generating: false,
        generatingStatus: '',
        errorMessage: error.message || '生成失败，请稍后重试'
      });
    });
  },

  /* -------------------- 结果操作 -------------------- */

  handlePreviewImage() {
    const url = this.data.resultImages[0];
    if (!url) return;
    wx.previewImage({ urls: this.data.resultImages, current: url });
  },

  handleSaveResult() {
    const url = this.data.resultImages[0];
    if (!url) return;
    const that = this;

    wx.showLoading({ title: '正在保存...', mask: true });
    wx.downloadFile({
      url: url,
      success: function(res) {
        wx.saveImageToPhotosAlbum({
          filePath: res.tempFilePath,
          success: function() {
            wx.hideLoading();
            that.setData({ savedTip: '已保存到相册啦 🎉' });
            wx.showToast({ title: '已保存到相册', icon: 'success' });
          },
          fail: function(err) {
            wx.hideLoading();
            console.error('[AI画板] 保存到相册失败:', err);
            wx.showToast({ title: '保存失败，请授权相册权限', icon: 'none' });
          }
        });
      },
      fail: function() {
        wx.hideLoading();
        wx.showToast({ title: '图片下载失败，请重试', icon: 'none' });
      }
    });
  },

  handleClearResult() {
    this.setData({ resultImages: [], resultPrompt: '', errorMessage: '', savedTip: '' });
  }
});
