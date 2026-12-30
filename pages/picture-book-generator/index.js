const wcodeApi = require('../../utils/wcode-api.js');
const dbService = require('../../utils/db-service.js');

Page({
  data: {
    childPhoto: '',
    childPhotoFileId: '',
    qVersionImage: '',
    qVersionFileId: '',
    qVersionProviderUrl: '',
    qVersionImageLoadError: false,
    storyPages: [],
    loading: false,
    currentStep: 'upload',
    childName: '',
    childAgeIndex: 1,
    storyTheme: '',
    storyTitle: '',
    currentPageIndex: 0,
    inputMode: 'theme',
    customPrompt: '',
    ageGroups: ['1-3岁', '4-6岁', '7-9岁', '10-12岁']
  },

  onLoad(options) {
    console.log('[绘本生成] 页面加载');
  },

  /**
   * 图片加载成功
   */
  onQVersionImageLoad(e) {
    console.log('[绘本生成] Q版形象图片加载成功');
    this.setData({ qVersionImageLoadError: false });
  },

  /**
   * 图片加载失败 - 尝试降级方案
   */
  onQVersionImageError(e) {
    console.log('[绘本生成] Q版形象图片加载失败:', e);
    console.log('[绘本生成] 尝试使用第三方链接');
    
    const providerUrl = this.data.qVersionProviderUrl;
    
    if (providerUrl) {
      console.log('[绘本生成] 尝试使用providerUrl:', providerUrl);
      this.setData({
        qVersionImage: providerUrl });
    } else {
      console.log('[绘本生成] 所有方案都失败，显示错误');
      this.setData({ qVersionImageLoadError: true });
      wx.showToast({
        title: '图片加载失败',
        icon: 'none',
        duration: 3000
      });
    }
  },

  /**
   * 处理照片上传
   */
  handleUploadPhoto() {
    const that = this;
    console.log('[绘本生成] 选择照片');
    
    wx.chooseImage({
      count: 1,
      sizeType: ['original'],
      sourceType: ['album', 'camera'],
      success: function(res) {
        if (res.tempFilePaths && res.tempFilePaths.length > 0) {
          const tempFilePath = res.tempFilePaths[0];
          console.log('[绘本生成] 照片选择成功:', tempFilePath);
          
          that.setData({
            childPhoto: tempFilePath,
            childPhotoFileId: '',
            qVersionImage: '',
            qVersionFileId: '',
            qVersionProviderUrl: '',
            storyPages: [],
            storyTitle: '',
            currentPageIndex: 0,
            currentStep: 'upload'
          });
          
          wx.showToast({
            title: '照片选择成功',
            icon: 'success'
          });
        }
      },
      fail: function(error) {
        // 判断是不是用户取消操作
        const isCancel = error && error.errMsg && error.errMsg.includes('cancel');
        if (isCancel) {
          console.log('[绘本生成] 用户取消选择照片');
        } else {
          console.error('[绘本生成] 照片选择失败:', error);
          wx.showToast({
            title: '选择照片失败，请重试',
            icon: 'none',
            duration: 3000
          });
        }
      }
    });
  },

  /**
   * 处理年龄组选择
   */
  onChangeAgeGroup(e) {
    const index = parseInt(e.detail.value);
    this.setData({ childAgeIndex: index });
  },

  /**
   * 处理孩子姓名输入
   */
  onInputChildName(e) {
    this.setData({ childName: e.detail.value });
  },

  /**
   * 处理故事主题输入
   */
  onInputStoryTheme(e) {
    this.setData({ storyTheme: e.detail.value });
  },

  /**
   * 处理自定义提示输入
   */
  onInputCustomPrompt(e) {
    this.setData({ customPrompt: e.detail.value });
  },

  /**
   * 设置输入模式
   */
  setInputMode(e) {
    const mode = e.currentTarget.dataset.mode;
    this.setData({ inputMode: mode });
  },

  /**
   * 上传照片到云存储
   * @param {string} filePath - 临时文件路径
   * @returns {Promise}
   */
  uploadPhotoToCloudStorage(filePath) {
    const that = this;
    return new Promise(function(resolve, reject) {
      const cloudPath = 'qversion-photos/' + Date.now() + '_' + (that.data.childName || 'child') + '.jpg';
      
      console.log('[绘本生成] 开始上传照片到云存储:', cloudPath);
      
      wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: filePath,
        success: function(res) {
          console.log('[绘本生成] 照片上传成功:', res.fileID);
          resolve({
            success: true,
            fileID: res.fileID
          });
        },
        fail: function(err) {
          console.error('[绘本生成] 照片上传失败:', err);
          reject(new Error('照片上传失败: ' + err.errMsg));
        }
      });
    });
  },

  /**
   * 获取年龄组描述
   */
  getAgeFromAgeGroup(index) {
    const ageGroups = this.data.ageGroups;
    return ageGroups[index] || '4-6岁';
  },

  /**
   * 处理生成Q版形象
   */
  handleGenerateQVersion() {
    const that = this;

    if (!that.data.childPhoto) {
      wx.showToast({
        title: '请先上传照片',
        icon: 'none'
      });
      return;
    }

    if (!that.data.childName) {
      wx.showToast({
        title: '请填写孩子姓名',
        icon: 'none'
      });
      return;
    }

    that.setData({
      loading: true,
      currentStep: 'generate-q'
    });

    wx.showLoading({
      title: '正在上传照片...',
      mask: true
    });

    that.uploadPhotoToCloudStorage(that.data.childPhoto).then(function(uploadResult) {
      if (!uploadResult.success) {
        throw new Error(uploadResult.error || '照片上传失败');
      }

      that.setData({ childPhotoFileId: uploadResult.fileID });

      wx.showLoading({
        title: 'AI正在生成Q版形象...',
        mask: true
      });

      const childAge = that.getAgeFromAgeGroup(that.data.childAgeIndex);

      console.log('[绘本生成] 开始调用万码云API生成Q版形象');
      console.log('[绘本生成] 参数:', {
        imageUrl: uploadResult.fileID,
        childName: that.data.childName,
        childAge: childAge
      });

      return wcodeApi.generateQVersion({
        imageUrl: uploadResult.fileID,
        childName: that.data.childName,
        childAge: childAge
      });

    }).then(function(qResult) {
      wx.hideLoading();
      console.log('[绘本生成] Q版形象生成结果:', qResult);

      if (qResult.success && qResult.qVersionUrl) {
        that.setData({
          loading: false,
          qVersionImage: qResult.qVersionUrl,
          qVersionFileId: qResult.qVersionFileId,
          qVersionProviderUrl: qResult.providerImageUrl,
          currentStep: 'generate-story'
        });
        wx.showToast({
          title: 'Q版形象生成成功',
          icon: 'success'
        });
      } else {
        throw new Error(qResult.error || 'Q版形象生成失败');
      }
    }).catch(function(error) {
      wx.hideLoading();
      console.error('[绘本生成] Q版形象生成失败:', error);
      
      that.setData({
        loading: false,
        currentStep: 'upload'
      });
      
      let errorMessage = error.message || '生成失败，请重试';
      
      if (errorMessage.includes('TIME_LIMIT_EXCEEDED') || errorMessage.includes('超时')) {
        errorMessage = 'AI生成需要较长时间，请点击重试';
      }
      
      wx.showToast({
        title: errorMessage,
        icon: 'none',
        duration: 4000
      });
    });
  },

  /**
   * 处理生成绘本故事 - 完整分步流程
   */
  handleGenerateStory() {
    const that = this;

    if (!that.data.qVersionImage) {
      wx.showToast({
        title: '请先生成Q版形象',
        icon: 'none'
      });
      return;
    }

    if (that.data.inputMode === 'theme') {
      if (!that.data.storyTheme || !that.data.storyTheme.trim()) {
        wx.showToast({
          title: '请输入故事主题',
          icon: 'none'
        });
        return;
      }
    } else {
      if (!that.data.customPrompt || !that.data.customPrompt.trim()) {
        wx.showToast({
          title: '请输入完整的故事题目',
          icon: 'none'
        });
        return;
      }
    }

    that.setData({
      loading: true,
      currentStep: 'generate-story'
    });

    const childAge = that.getAgeFromAgeGroup(that.data.childAgeIndex);
    const themeToUse = that.data.inputMode === 'custom' ? that.data.customPrompt : that.data.storyTheme;

    console.log('[绘本生成] 开始生成绘本故事');
    console.log('[绘本生成] 主题:', themeToUse);

    that.generateCompleteStory(themeToUse, childAge);
  },

  /**
   * 完整生成流程：故事 + 图片
   */
  generateCompleteStory(themeToUse, childAge) {
    const that = this;
    let storyPages = [];
    let storyTitle = '';

    // 第一步：显示正在生成故事
    wx.showLoading({
      title: '正在生成第1个片段故事',
      mask: true
    });

    // 显示分片段的进度
    setTimeout(function() {
      wx.showLoading({
        title: '正在生成第2个片段故事',
        mask: true
      });
    }, 700);

    setTimeout(function() {
      wx.showLoading({
        title: '正在生成第3个片段故事',
        mask: true
      });
    }, 1400);

    setTimeout(function() {
      wx.showLoading({
        title: '正在生成第4个片段故事',
        mask: true
      });
    }, 2100);

    setTimeout(function() {
      wx.showLoading({
        title: '正在生成第5个片段故事',
        mask: true
      });
    }, 2800);

    // 调用API生成完整故事
    setTimeout(function() {
      wcodeApi.generateStoryPages({
        theme: themeToUse,
        childName: that.data.childName,
        childAge: childAge
      }).then(function(storyResult) {
        console.log('[绘本生成] 故事生成成功:', storyResult);
        storyTitle = storyResult.title;
        storyPages = storyResult.pages || [];

        // 先设置初始页面（用Q版图）
        const initialPages = [];
        for (let i = 0; i < storyPages.length; i++) {
          const page = storyPages[i];
          initialPages.push({
            text: page.text,
            storyText: page.text,
            scene: page.scene,
            imageUrl: that.data.qVersionImage, // 先用Q版图
            transformed: false
          });
        }

        that.setData({
          storyTitle: storyTitle,
          storyPages: initialPages,
          currentPageIndex: 0
        });

        // 第二步：逐张生成故事图片
        that.generateImagesStepByStep(storyPages, 0);

      }).catch(function(error) {
        wx.hideLoading();
        console.error('[绘本生成] 故事生成失败:', error);
        
        that.setData({
          loading: false,
          currentStep: 'generate-story'
        });
        
        wx.showToast({
          title: error.message || '故事生成失败，请重试',
          icon: 'none',
          duration: 3000
        });
      });
    }, 3300);
  },

  /**
   * 分步生成图片 - 带进度提示
   */
  generateImagesStepByStep(storyPages, currentIndex) {
    const that = this;
    const totalPages = storyPages.length;

    if (currentIndex >= totalPages) {
      // 全部完成
      wx.hideLoading();
      that.setData({
        loading: false,
        currentStep: 'preview'
      });
      wx.showToast({
        title: '绘本生成成功！',
        icon: 'success',
        duration: 2000
      });
      console.log('[绘本生成] 所有图片生成完成！');
      return;
    }

    const page = storyPages[currentIndex];
    const pageNum = currentIndex + 1;

    // 显示进度：正在生成第X个故事图片
    wx.showLoading({
      title: '正在生成第' + pageNum + '个故事图片',
      mask: true
    });

    console.log('[绘本生成] 正在生成第' + pageNum + '张图片，场景:', page.scene);

    // 构建图片优化prompt（随后会由 agnes-3.0-flash 按图生图结构润色）
    const scenePrompt = page.scene || page.text || '优化图片';
    const pageText = page.text || '';
    const imagePrompt = '把参考图中的Q版主角放进新的故事情景里：' + scenePrompt + (pageText ? '。画面内容：' + pageText : '');

    if (!that.data.qVersionImage) {
      // 没有Q版图片，直接用Q版图（应该不会到这里）
      console.log('[绘本生成] 没有Q版图片，第' + pageNum + '张跳过');
      setTimeout(function() {
        that.generateImagesStepByStep(storyPages, currentIndex + 1);
      }, 300);
      return;
    }

    // 调用API优化图片，用Q版图片链接作为源
    wcodeApi.transformImageForStory({
      sourceUrl: that.data.qVersionImage, // 用Q版第三方链接作为源
      prompt: imagePrompt,
      context: '这是绘本《' + (that.data.storyTitle || '我的绘本') + '》第' + pageNum + '页的插画，主角是同一个Q版小朋友，请保持角色形象、画风和构图一致',
      size: '1K',
      ratio: '1:1',
      fallbackImage: that.data.qVersionImage,
      pageIndex: currentIndex
    }).then(function(imgResult) {
      console.log('[绘本生成] 第' + pageNum + '张图片生成结果:', imgResult);
      
      const newPages = that.data.storyPages;
      if (newPages[currentIndex]) {
        if (imgResult.success && imgResult.qVersionUrl) {
          newPages[currentIndex].imageUrl = imgResult.qVersionUrl;
          newPages[currentIndex].transformed = true;
          console.log('[绘本生成] 更新第' + pageNum + '张图片');
        }
        that.setData({ storyPages: newPages });
      }
      
      // 进入下一步
      setTimeout(function() {
        that.generateImagesStepByStep(storyPages, currentIndex + 1);
      }, 200);
      
    }).catch(function(err) {
      console.error('[绘本生成] 第' + pageNum + '张图片生成失败:', err);
      // 失败了也继续下一步
      setTimeout(function() {
        that.generateImagesStepByStep(storyPages, currentIndex + 1);
      }, 300);
    });
  },

  /**
   * 生成单页故事文本
   */
  generateStoryPageText(theme, childName, childAge, pageIndex) {
    const name = childName || '小朋友';
    const age = childAge || '4-6岁';
    
    const storyStarters = [
      '很久很久以前，有一个叫' + name + '的小朋友，住在一个充满' + theme + '的地方。',
      '有一天，' + name + '决定去探索一个关于' + theme + '的奇妙世界。',
      '在一个阳光明媚的早晨，' + name + '开始了一段关于' + theme + '的神奇冒险。'
    ];
    
    return storyStarters[pageIndex % storyStarters.length];
  },

  /**
   * 处理页面切换
   */
  onChangePage(e) {
    this.setData({ currentPageIndex: e.detail.current });
  },

  /**
   * 上一页
   */
  prevPage() {
    if (this.data.currentPageIndex > 0) {
      this.setData({ currentPageIndex: this.data.currentPageIndex - 1 });
    }
  },

  /**
   * 下一页
   */
  nextPage() {
    if (this.data.currentPageIndex < this.data.storyPages.length - 1) {
      this.setData({ currentPageIndex: this.data.currentPageIndex + 1 });
    }
  },

  /**
   * 重置
   */
  handleReset() {
    this.setData({
      childPhoto: '',
      childPhotoFileId: '',
      qVersionImage: '',
      qVersionFileId: '',
      qVersionProviderUrl: '',
      storyPages: [],
      storyTitle: '',
      currentStep: 'upload',
      childName: '',
      childAgeIndex: 1,
      currentPageIndex: 0,
      storyTheme: '',
      customPrompt: '',
      inputMode: 'theme'
    });
  },

  /**
   * 保存绘本
   */
  handleSaveStory() {
    const that = this;
    
    // 检查是否有绘本数据
    if (!that.data.storyPages || that.data.storyPages.length === 0) {
      wx.showToast({
        title: '请先生成绘本',
        icon: 'none'
      });
      return;
    }
    
    // 获取用户ID
    const userId = wx.getStorageSync('userId') || wx.getStorageSync('openid');
    if (!userId) {
      wx.showToast({
        title: '请先登录',
        icon: 'none'
      });
      return;
    }
    
    wx.showLoading({
      title: '正在保存...',
      mask: true
    });
    
    // 准备绘本数据
    const childAge = that.getAgeFromAgeGroup(that.data.childAgeIndex);
    const bookData = {
      title: that.data.storyTitle || '我的绘本',
      theme: that.data.storyTheme || that.data.customPrompt || '',
      childName: that.data.childName || '',
      childAge: childAge,
      pages: that.data.storyPages,
      coverImage: that.data.storyPages[0] && that.data.storyPages[0].imageUrl || '',
      qVersionImage: that.data.qVersionImage || '',
      originalPhoto: that.data.childPhotoFileId || ''
    };
    
    console.log('[绘本生成] 准备保存绘本:', bookData);
    
    // 调用数据库保存
    dbService.savePictureBook(userId, bookData, function(err, result) {
      wx.hideLoading();
      
      if (err || !result || !result.success) {
        console.error('[绘本生成] 保存失败:', err);
        wx.showToast({
          title: '保存失败，请重试',
          icon: 'none',
          duration: 2000
        });
        return;
      }
      
      console.log('[绘本生成] 保存成功:', result);
      
      wx.showToast({
        title: '保存成功',
        icon: 'success',
        duration: 1500
      });
      
      // 延迟跳转到绘本详情页面
      setTimeout(function() {
        wx.redirectTo({
          url: '/pages/picture-book-detail/index?id=' + result.id
        });
      }, 1500);
    });
  }
});
