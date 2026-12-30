var aiApi = require('../../utils/ai-api.js');

Page({
  data: {
    // 主题选择
    themes: [
      { key: 'adventure', name: '冒险', icon: '/assets/icons/1f3d4.png' },
      { key: 'friendship', name: '友谊', icon: '/assets/icons/1f91d.png' },
      { key: 'family', name: '亲情', icon: '‍‍' },
      { key: 'dream', name: '梦想', icon: '/assets/icons/2b50.png' },
      { key: 'nature', name: '自然', icon: '/assets/icons/1f33f.png' },
      { key: 'science', name: '科学', icon: '/assets/icons/1f52c.png' },
      { key: 'fairy_tale', name: '童话', icon: '/assets/icons/1f3f0.png' },
      { key: 'animal', name: '动物', icon: '/assets/icons/1f43e.png' },
      { key: 'space', name: '太空', icon: '/assets/icons/1f680.png' },
      { key: 'magic', name: '魔法', icon: '/assets/icons/2728.png' },
      { key: 'growth', name: '成长', icon: '/assets/icons/1f331.png' },
      { key: 'detective', name: '侦探', icon: '/assets/icons/1f50d.png' },
      { key: 'food', name: '美食', icon: '/assets/icons/1f373.png' },
      { key: 'music', name: '音乐', icon: '/assets/icons/1f3b5.png' },
      { key: 'career', name: '职业', icon: '/assets/icons/1f468-200d-2695-fe0f.png' }
    ],
    selectedTheme: '',
    
    // 题目模式
    titleMode: 'auto', // 'auto' = AI自动生成, 'custom' = 手动输入
    autoTitle: '',
    customTitle: '',
    
    // 故事配置
    childAge: '请选择儿童年龄',
    childAgeIndex: 0,
    childName: '', // 主角名字（用于保持人物一致性）
    
    // 生成状态
    isGenerating: false,
    generatingProgress: 0,
    generatingStatus: '',
    currentSegment: 0,
    totalSegments: 5,
    
    // 故事结果
    storyResult: null,
    storySegments: [],
    
    // 绘本结果
    pictureBookResult: null,
    pictureBookLoading: false,
    pictureBookError: ''
  },

  // ==================== 主题选择 ====================

  onSelectTheme: function(e) {
    var theme = e.currentTarget.dataset.theme;
    var autoTitle = this.data.autoTitle;
    
    // 如果选择了主题，且当前是自动生成模式，则自动生成题目
    if (this.data.titleMode === 'auto') {
      autoTitle = this.generateAutoTitle(theme.name);
    }
    
    this.setData({
      selectedTheme: theme.key,
      autoTitle: autoTitle
    });
  },

  // 自动生成 5-10 个字的题目
  generateAutoTitle: function(themeName) {
    var titles = {
      '冒险': ['勇敢小探险家', '神奇寻宝记', '森林大冒险', '奇妙的旅程', '勇气大考验', '探险家的秘密'],
      '友谊': ['最好的朋友', '友谊的力量', '我们一起玩', '分享的快乐', '好朋友的故事', '友谊桥'],
      '亲情': ['家的温暖', '妈妈的爱', '爸爸的大手', '温暖的家', '爱的抱抱', '幸福一家人'],
      '梦想': ['小星星的梦想', '飞向太空', '梦想成真', '小小发明家', '梦想画板', '追风筝'],
      '自然': ['春天的花', '小树的成长', '四季的故事', '雨后彩虹', '风的声音', '小露珠'],
      '科学': ['神奇的实验', '为什么会下雨', '小小科学家', '探索未知', '发现的秘密', '科学小达人'],
      '童话': ['魔法森林', '灰姑娘的梦', '小红帽新传', '睡美人', '仙女的礼物', '水晶鞋'],
      '动物': ['小兔找妈妈', '小熊学本领', '勇敢的小鸭', '森林音乐会', '小猫咪冒险', '大象与小鸟'],
      '太空': ['去月亮玩', '星星的孩子', '太空冒险', '火星探险', '银河之旅', '宇航员梦想'],
      '魔法': ['魔法棒', '神奇的画笔', '魔法学院', '魔法药水', '隐身斗篷', '魔法钥匙'],
      '成长': ['我长大了', '第一次自己睡', '学会分享', '勇敢说对不起', '成长的烦恼', '小小男子汉'],
      '侦探': ['神秘失踪案', '谁是真凶', '校园谜案', '宝石失窃记', '脚印的秘密', '午夜钟声'],
      '美食': ['小小厨师', '美味蛋糕', '妈妈的拿手菜', '美食大比拼', '幸福的味道', '彩虹蛋糕'],
      '音乐': ['音乐盒的秘密', '钢琴梦想家', '森林音乐会', '会唱歌的鸟儿', '魔法小提琴', '节奏大师'],
      '职业': ['小小医生', '我的梦想职业', '消防员叔叔', '老师的故事', '警察抓坏人', '宇航员日记']
    };
    
    var themeTitles = titles[themeName] || ['奇妙的故事', '精彩的故事', '有趣的故事'];
    var randomIndex = Math.floor(Math.random() * themeTitles.length);
    return themeTitles[randomIndex];
  },

  // 切换题目模式
  onToggleTitleMode: function() {
    var mode = this.data.titleMode === 'auto' ? 'custom' : 'auto';
    this.setData({ titleMode: mode });
  },

  // 自定义题目输入
  onCustomTitleInput: function(e) {
    var value = e.detail.value || '';
    if (value.length > 10) {
      value = value.substring(0, 10);
      wx.showToast({ title: '题目不能超过10个字', icon: 'none', duration: 2000 });
    }
    this.setData({ customTitle: value });
  },

  onAgeChange: function(e) {
    var index = parseInt(e.detail.value);
    var ages = ['请选择儿童年龄', '1-3岁', '4-6岁', '7-9岁', '10-12岁'];
    if (index >= 0 && index < ages.length) {
      this.setData({
        childAge: ages[index],
        childAgeIndex: index
      });
    }
  },

  // ==================== 生成故事 ====================

  onGenerateStory: function() {
    var that = this;
    var theme = this.data.selectedTheme;
    var titleMode = this.data.titleMode;
    var customTitle = this.data.customTitle;
    var autoTitle = this.data.autoTitle;
    var childAge = this.data.childAge;
    var childName = this.data.childName;

    // 验证
    if (!theme) {
      wx.showToast({ title: '请先选择一个主题', icon: 'none', duration: 2000 });
      return;
    }

    if (childAge === '请选择儿童年龄') {
      wx.showToast({ title: '请选择儿童年龄', icon: 'none', duration: 2000 });
      return;
    }

    var finalTitle = '';
    if (titleMode === 'custom') {
      if (!customTitle || !customTitle.trim()) {
        wx.showToast({ title: '请输入自定义题目', icon: 'none', duration: 2000 });
        return;
      }
      finalTitle = customTitle.trim();
    } else {
      if (!autoTitle) {
        autoTitle = this.generateAutoTitle(this.getThemeName(theme));
        this.setData({ autoTitle: autoTitle });
      }
      finalTitle = autoTitle;
    }

    // 开始生成（不跳转进度页面，在当前页面显示进度）
    this.setData({
      storyResult: null,
      storySegments: []
    });

    wx.setStorageSync('currentGeneratedStory', null);
    this.startStoryGeneration(theme, finalTitle, childAge, childName);
  },

  startStoryGeneration: function(theme, title, childAge, childName) {
    var that = this;

    this.setData({
      isGenerating: true,
      generatingProgress: 0,
      generatingStatus: '正在生成故事片段...',
      currentSegment: 0,
      totalSegments: 5
    });

    // 分5个片段生成故事，并为每个片段生成配套的动漫图片
    this.generateStoryWithImages(theme, title, childAge, childName).then(function(result) {
      var storyResult = {
        title: title,
        theme: that.getThemeName(theme),
        ageGroup: childAge,
        segments: result.segments,
        images: result.images
      };

      that.setData({
        isGenerating: false,
        storyResult: storyResult,
        storySegments: storyResult.segments
      });

      wx.setStorageSync('currentGeneratedStory', storyResult);

      // 直接跳转到故事预览页面
      wx.navigateTo({
        url: '/pages/story-preview/index'
      });
    }).catch(function(error) {
      that.setData({
        isGenerating: false,
        generatingStatus: '生成失败：' + (error.message || '未知错误')
      });

      wx.showToast({ title: '生成失败，请重试', icon: 'none', duration: 2000 });
    });
  },

  generateStoryWithImages: function(theme, title, childAge, childName) {
    var that = this;
    var segments = [];
    var images = [];
    var segmentNames = ['开端', '发展', '高潮', '转折', '结局'];
    var themeName = this.getThemeName(theme);
    
    // 构建主角人物描述（用于保持图片人物一致性）
    var characterDesc = childName ? '主角名字叫"' + childName + '"，是一个可爱的小朋友。' : '主角是一个可爱的小朋友。';

    return new Promise(function(resolve, reject) {
      // 生成第1个片段
      that.generateSingleSegment(1, segmentNames[0], theme, title, childAge, childName).then(function(result) {
        segments.push(result);
        that.updateProgress(10, 1, '正在生成第1个故事片段...');
        return that.generateSegmentImage(themeName, title, result.text, 1, characterDesc);
      }).then(function(imageResult) {
        images.push(imageResult);
        that.updateProgress(20, 1, '正在生成第1个片段配图...');
        return that.generateSingleSegment(2, segmentNames[1], theme, title, childAge, childName);
      }).then(function(result) {
        segments.push(result);
        that.updateProgress(30, 2, '正在生成第2个故事片段...');
        return that.generateSegmentImage(themeName, title, result.text, 2, characterDesc);
      }).then(function(imageResult) {
        images.push(imageResult);
        that.updateProgress(40, 2, '正在生成第2个片段配图...');
        return that.generateSingleSegment(3, segmentNames[2], theme, title, childAge, childName);
      }).then(function(result) {
        segments.push(result);
        that.updateProgress(50, 3, '正在生成第3个故事片段...');
        return that.generateSegmentImage(themeName, title, result.text, 3, characterDesc);
      }).then(function(imageResult) {
        images.push(imageResult);
        that.updateProgress(60, 3, '正在生成第3个片段配图...');
        return that.generateSingleSegment(4, segmentNames[3], theme, title, childAge, childName);
      }).then(function(result) {
        segments.push(result);
        that.updateProgress(70, 4, '正在生成第4个故事片段...');
        return that.generateSegmentImage(themeName, title, result.text, 4, characterDesc);
      }).then(function(imageResult) {
        images.push(imageResult);
        that.updateProgress(80, 4, '正在生成第4个片段配图...');
        return that.generateSingleSegment(5, segmentNames[4], theme, title, childAge, childName);
      }).then(function(result) {
        segments.push(result);
        that.updateProgress(90, 5, '正在生成第5个故事片段...');
        return that.generateSegmentImage(themeName, title, result.text, 5, characterDesc);
      }).then(function(imageResult) {
        images.push(imageResult);
        that.updateProgress(100, 5, '全部生成完成！');
        resolve({ segments: segments, images: images });
      }).catch(function(error) {
        console.error('[AI故事] 片段生成失败:', error);
        reject(error);
      });
    });
  },

  updateProgress: function(progress, segment, status) {
    this.setData({
      generatingProgress: progress,
      currentSegment: segment,
      generatingStatus: status
    });
  },

  // 生成单个片段
  generateSingleSegment: function(segmentIndex, segmentName, theme, title, childAge, childName) {
    var themeName = this.getThemeName(theme);
    var segmentPrompts = {
      1: '请为故事"' + title + '"写开端部分（约100字）。这是一个适合' + childAge + '的关于"' + themeName + '"的故事。描述故事背景和主角登场，语言简单易懂，富有童趣。',
      2: '请为故事"' + title + '"写发展部分（约100字）。描述故事的发展和冲突的萌芽，语言简单易懂，富有童趣。',
      3: '请为故事"' + title + '"写高潮部分（约100字）。描述故事的高潮和最紧张的时刻，语言简单易懂，富有童趣。',
      4: '请为故事"' + title + '"写转折部分（约100字）。描述故事的转折和问题的解决过程，语言简单易懂，富有童趣。',
      5: '请为故事"' + title + '"写结局部分（约100字）。描述故事的结局和美好的结尾，语言简单易懂，富有童趣。'
    };

    var prompt = segmentPrompts[segmentIndex];
    if (childName) {
      prompt += ' 故事主角名字叫"' + childName + '"。';
    }

    return aiApi.chatCompletions([
      {
        role: 'system',
        content: '你是一位专业的儿童故事作家。请用简单、温暖、富有想象力的语言创作儿童故事片段。每段约100字。'
      },
      {
        role: 'user',
        content: prompt
      }
    ], {
      temperature: 0.8,
      maxTokens: 300
    }).then(function(response) {
      if (response.success && response.content) {
        return {
          index: segmentIndex,
          name: segmentName,
          text: response.content.trim()
        };
      } else {
        throw new Error(response.error || '片段生成失败');
      }
    });
  },

  // 为故事片段生成配套的动漫图片
  generateSegmentImage: function(themeName, title, segmentText, segmentIndex, characterDesc) {
    // 构建图片生成的prompt，确保同一个主题人物的一致性
    var imagePrompt = '儿童绘本插画风格，主题："' + themeName + '"，故事："《' + title + '》"。' +
      characterDesc +
      ' 这是第' + segmentIndex + '个场景。片段内容："' + segmentText.substring(0, 80) + '"。' +
      ' 风格要求：可爱的动漫风格，色彩明亮温馨，线条简洁流畅，适合4-6岁儿童。' +
      ' 画面要求：清晰展示主角形象，背景简洁但富有细节，突出故事场景和氛围。';

    return aiApi.chatCompletions([
      {
        role: 'system',
        content: '你是一位专业的儿童绘本插画师。请根据故事内容，用简洁的语言描述一幅适合儿童绘本的配图场景，约50字。请描述画面中的人物动作、表情、背景和氛围。'
      },
      {
        role: 'user',
        content: imagePrompt + ' 请描述这幅画面的内容。'
      }
    ], {
      temperature: 0.7,
      maxTokens: 200
    }).then(function(response) {
      if (response.success && response.content) {
        return {
          segmentIndex: segmentIndex,
          prompt: imagePrompt,
          description: response.content.trim(),
          // 注意：这里返回的是配图描述
          // 后续可以扩展为实际调用vision API生成图片
          imageUrl: null
        };
      } else {
        throw new Error(response.error || '配图描述生成失败');
      }
    });
  },

  // 获取主题名称
  getThemeName: function(themeKey) {
    var themes = this.data.themes;
    for (var i = 0; i < themes.length; i++) {
      if (themes[i].key === themeKey) {
        return themes[i].name;
      }
    }
    return '冒险';
  },

  // ==================== 重置 ====================

  onReset: function() {
    this.setData({
      selectedTheme: '',
      titleMode: 'auto',
      autoTitle: '',
      customTitle: '',
      childAge: '请选择儿童年龄',
      childAgeIndex: 0,
      childName: '',
      isGenerating: false,
      generatingProgress: 0,
      generatingStatus: '',
      currentSegment: 0,
      storyResult: null,
      storySegments: []
    });
  },

  // ==================== 绘本生成 ====================

  onGeneratePictureBook: function() {
    var that = this;
    var theme = this.data.selectedTheme;
    
    if (!theme) {
      wx.showToast({ title: '请先选择一个主题', icon: 'none', duration: 2000 });
      return;
    }
    
    this.setData({
      pictureBookLoading: true,
      pictureBookError: '',
      pictureBookResult: null
    });
    
    wx.showLoading({ title: '正在生成绘本...', mask: true });
    
    aiApi.generateStoryPages({
      theme: this.getThemeName(theme),
      childName: this.data.childName || '小朋友',
      childAge: this.data.childAge || '4-6岁'
    }).then(function(result) {
      if (result.success) {
        that.setData({
          pictureBookResult: {
            title: result.title || '我的绘本',
            pages: result.pages || []
          },
          pictureBookLoading: false
        });
        wx.hideLoading();
        wx.showToast({ title: '绘本生成成功！', icon: 'success', duration: 2000 });
      } else {
        throw new Error(result.error || '生成失败');
      }
    }).catch(function(error) {
      wx.hideLoading();
      console.error('[绘本] 生成失败:', error);
      that.setData({
        pictureBookLoading: false,
        pictureBookError: error.message || '绘本生成失败'
      });
      wx.showToast({ title: '生成失败', icon: 'none', duration: 2000 });
    });
  },

  onPreviewPictureBook: function() {
    var pictureBook = this.data.pictureBookResult;
    if (!pictureBook) {
      wx.showToast({ title: '请先生成绘本', icon: 'none', duration: 2000 });
      return;
    }
    
    wx.setStorageSync('currentPictureBook', pictureBook);
    wx.navigateTo({
      url: '/pages/picture-book-preview/index'
    });
  }
});
