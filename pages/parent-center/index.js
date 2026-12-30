var dbService = require('../../utils/db-service.js');
var voiceService = require('../../utils/voice-service.js');

var _systemInfo = null;
try {
  _systemInfo = wx.getSystemInfoSync();
} catch (e) {
  _systemInfo = { platform: 'unknown' };
}

function isPcPlatform() {
  var plat = (_systemInfo && _systemInfo.platform) || '';
  return plat === 'windows' || plat === 'mac';
}

function isDevtools() {
  var plat = (_systemInfo && _systemInfo.platform) || '';
  return plat === 'devtools';
}

var _recorderSupported = !isPcPlatform();
var _recorderManager = null;
if (_recorderSupported) {
  try {
    _recorderManager = wx.getRecorderManager();
  } catch (e) {
    _recorderSupported = false;
    console.error('[ParentCenter] RecorderManager 初始化失败:', e);
  }
}

var _globalRecordResult = null;
var _globalRecordingTimer = null;

var RECORDER_UNSUPPORTED_REASON = isPcPlatform()
  ? '当前 Windows / Mac 电脑版微信暂不支持录音功能，请在手机上打开小程序使用声音克隆。'
  : '当前设备暂不支持录音功能。';

var READING_SCRIPTS = [
  '春眠不觉晓，处处闻啼鸟。夜来风雨声，花落知多少。这首诗是唐代诗人孟浩然的《春晓》，描绘了春天的早晨景色。春日里沉睡不觉天已破晓，处处可以听到小鸟的啼叫声。昨夜的风雨声声，不知有多少花瓣已经凋零飘落。',
  '床前明月光，疑是地上霜。举头望明月，低头思故乡。这是李白的《静夜思》，表达了诗人对故乡的深深思念。明亮的月光洒在床前，仿佛铺上了一层白霜。抬头仰望天上的明月，低头思念远方的家乡。',
  '白日依山尽，黄河入海流。欲穷千里目，更上一层楼。王之涣的《登鹳雀楼》告诉我们，要站得更高才能看得更远。夕阳依傍着山峦慢慢沉落，滔滔黄河奔流入海。想要看到更远的地方，就要再登上更高一层楼。',
  '鹅鹅鹅，曲项向天歌。白毛浮绿水，红掌拨清波。骆宾王七岁时写的《咏鹅》，生动地描写了鹅在水中嬉戏的优美姿态。鹅儿弯曲着脖子朝天唱歌，洁白的羽毛浮在碧绿的水面上，红红的脚掌拨动着清清的水波。',
  '锄禾日当午，汗滴禾下土。谁知盘中餐，粒粒皆辛苦。李绅的《悯农》教育我们要珍惜粮食。农民在烈日当空的中午锄地，汗水滴落在禾苗下的泥土里。有谁知道碗盘中的饭菜，每一粒都饱含着农民的辛苦。',
  '离离原上草，一岁一枯荣。野火烧不尽，春风吹又生。白居易的《赋得古原草送别》赞美了小草顽强的生命力。原野上的野草长得多么茂盛，每年都会枯萎一次又茂盛一次。野火无法将它烧尽，春风吹来它又重新生长。',
  '危楼高百尺，手可摘星辰。不敢高声语，恐惊天上人。李白的《夜宿山寺》用夸张的手法描写了山寺的高耸。这座高楼高达百尺，站在楼上仿佛可以摘到天上的星星。不敢大声说话，生怕惊动了天上的仙人。',
  '泉眼无声惜细流，树阴照水爱晴柔。小荷才露尖尖角，早有蜻蜓立上头。杨万里的《小池》描绘了初夏池塘的美丽景色。泉水无声地流淌着，树荫映照在水面上。嫩绿的荷叶刚刚露出尖尖的角，就已经有蜻蜓飞来停在上面。',
  '两个黄鹂鸣翠柳，一行白鹭上青天。窗含西岭千秋雪，门泊东吴万里船。杜甫的《绝句》描绘了一幅生机勃勃的春天画面。两只黄鹂在翠绿的柳树上欢快地鸣叫，一行白鹭飞向蔚蓝的天空。',
  '日照香炉生紫烟，遥看瀑布挂前川。飞流直下三千尺，疑是银河落九天。李白的《望庐山瀑布》描写了庐山瀑布的壮观景象。阳光照射下香炉峰升起紫色的烟雾，远远望去瀑布像一匹白绢挂在山前。',
  '天街小雨润如酥，草色遥看近却无。最是一年春好处，绝胜烟柳满皇都。韩愈的《早春呈水部张十八员外》描写了早春时节的美景。京城的街道上细雨滋润如酥，远看草色青青近看却稀疏。这正是一年中最美的早春时节。',
  '碧玉妆成一树高，万条垂下绿丝绦。不知细叶谁裁出，二月春风似剪刀。贺知章的《咏柳》赞美了春天柳树的美丽。高高的柳树像是用碧玉装扮而成，万千条柳枝垂下来像绿色的丝带。不知道这细细的柳叶是谁裁剪出来的。',
  '葡萄美酒夜光杯，欲饮琵琶马上催。醉卧沙场君莫笑，古来征战几人回。王翰的《凉州词》描写了边塞将士豪迈的气概。甘醇的葡萄美酒盛满夜光杯，正要畅饮时琵琶声催促出征。即使醉倒在战场上请不要笑话。',
  '秦时明月汉时关，万里长征人未还。但使龙城飞将在，不教胡马度阴山。王昌龄的《出塞》表达了保家卫国的豪情壮志。明月还是秦汉时的明月，边关还是秦汉时的边关。如果龙城的飞将军李广还在，绝不让匈奴的军队越过阴山。',
  '寒雨连江夜入吴，平明送客楚山孤。洛阳亲友如相问，一片冰心在玉壶。王昌龄的《芙蓉楼送辛渐》表达了诗人高洁的品格。迷蒙的烟雨连夜洒遍吴地江天，清晨送走好友只留下楚山孤独。洛阳的亲朋好友如果问起我，请告诉他们我的心像玉壶里的冰一样纯洁。',
  '空山不见人，但闻人语响。返景入深林，复照青苔上。王维的《鹿柴》描写了山林的幽静。空旷的山林中看不见人影，只听到有人说话的声音。夕阳的余晖映入深林，又照在青苔上面。',
  '千山鸟飞绝，万径人踪灭。孤舟蓑笠翁，独钓寒江雪。柳宗元的《江雪》描绘了一个孤独渔翁的形象。所有的山上都看不到飞鸟的影子，所有的道路上都没有人的踪迹。只有一位披着蓑衣戴着斗笠的老翁，独自在寒冷的江面上钓鱼。',
  '松下问童子，言师采药去。只在此山中，云深不知处。贾岛的《寻隐者不遇》描写了寻访隐士的情景。在松树下询问童子，童子说师父采药去了。就在这座山中，可是云雾太深不知道在哪里。',
  '月落乌啼霜满天，江枫渔火对愁眠。姑苏城外寒山寺，夜半钟声到客船。张继的《枫桥夜泊》描写了旅途中的愁思。月亮落下乌鸦啼叫霜气满天，江边的枫树和渔船的灯火伴着忧愁入眠。姑苏城外的寒山寺，半夜的钟声传到了客船上。',
  '故人西辞黄鹤楼，烟花三月下扬州。孤帆远影碧空尽，唯见长江天际流。李白的《黄鹤楼送孟浩然之广陵》描写了送别友人的情景。老朋友在黄鹤楼与我辞别，在烟花三月的时节去了扬州。孤帆的影子消失在碧空尽头，只看见长江水向天边流去。'
];

function getRandomScript() {
  var index = Math.floor(Math.random() * READING_SCRIPTS.length);
  return READING_SCRIPTS[index];
}

Page({
  data: {
    voiceProfiles: [],
    loading: true,
    isGuest: true,
    recorderSupported: _recorderSupported,
    recorderUnavailableReason: _recorderSupported ? '' : RECORDER_UNSUPPORTED_REASON,
    showEditDialog: false,
    editingProfile: null,
    editName: '',
    editInputFocus: false,
    showSaveDialog: false,
    saveName: '',
    saveInputFocus: false,
    recordResult: null,
    isProcessingRecord: false,
    showInvitationCodeModal: false,
    showStoryReadingModal: false,
    isRecording: false,
    recordingDuration: 0,
    showCloneTestModal: false,
    cloneTestText: '',
    cloneTestLoading: false,
    cloneTestProfile: null,
    readingScript: '',

    /* AI 音色设计（MiMo VoiceDesign） */
    voiceDesignPresets: voiceService.getVoiceDesignPresets ? voiceService.getVoiceDesignPresets() : [],
    voiceDesignPresetIndex: -1,
    voiceDesignDesc: '',
    voiceDesignText: '小朋友你好呀，今天我们来听一个关于小兔子和大萝卜的故事吧。',
    voiceDesignLoading: false,
    voiceDesignAudioUrl: '',
    voiceDesignSaving: false,
    isDesignAudioPlaying: false
  },

  onLoad: function() {
    this._restoreRecordResult();
    this.checkLoginStatus();
  },

  onShow: function() {
    this.checkLoginStatus();
    this._restoreRecordResult();
  },

  onUnload: function() {
    if (_globalRecordingTimer) {
      clearInterval(_globalRecordingTimer);
      _globalRecordingTimer = null;
    }
    _globalRecordResult = null;
  },

  _restoreRecordResult: function() {
    var result = _globalRecordResult;
    if (!result) {
      try {
        result = wx.getStorageSync('parentCenterRecordResult');
      } catch (e) {}
    }
    if (result && result.tempFilePath && !this.data.recordResult) {
      _globalRecordResult = result;
      this.setData({
        recordResult: result,
        saveName: '',
        saveInputFocus: false,
        showSaveDialog: true
      });
      var that = this;
      setTimeout(function() {
        that.setData({ saveInputFocus: true });
      }, 300);
    }
  },

  handleStartRecording: function() {
    if (!_recorderSupported) {
      wx.showModal({
        title: '设备不支持录音',
        content: RECORDER_UNSUPPORTED_REASON,
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }
    this.setData({
      showStoryReadingModal: true,
      readingScript: getRandomScript()
    });
  },

  handleToggleRecording: function() {
    var that = this;
    if (!_recorderSupported) {
      wx.showModal({
        title: '设备不支持录音',
        content: RECORDER_UNSUPPORTED_REASON,
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }
    if (this.data.isRecording) {
      _recorderManager.stop();
    } else {
      wx.authorize({
        scope: 'scope.record',
        success: function() {
          _recorderManager.start({
            format: 'mp3',
            sampleRate: 16000,
            numberOfChannels: 1,
            encodeBitRate: 96000
          });
        },
        fail: function(err) {
          console.error('[ParentCenter] 录音权限获取失败:', err);
          wx.showModal({
            title: '需要录音权限',
            content: '请在设置中允许使用麦克风',
            confirmText: '去设置',
            success: function(res) {
              if (res.confirm) {
                wx.openSetting();
              }
            }
          });
        }
      });
    }
  },

  handleCloseStoryReading: function() {
    if (this.data.isRecording && _recorderManager) {
      _recorderManager.stop();
    }
    this.setData({ showStoryReadingModal: false, isRecording: false });
  },

  onSaveNameInput: function(e) {
    this.setData({ saveName: e.detail.value });
  },

  handleConfirmSave: function() {
    var that = this;
    if (this.data.isProcessingRecord) {
      wx.showToast({ title: '录音正在处理中，请稍候...', icon: 'none' });
      return;
    }
    if (!this.data.recordResult) {
      wx.showToast({ title: '录音数据丢失', icon: 'none' });
      return;
    }
    var userId = wx.getStorageSync('userId');
    var voiceName = this.data.saveName.trim() || ('声音配置 ' + new Date().toLocaleString());
    var tempFilePath = this.data.recordResult.tempFilePath;

    this.setData({ isProcessingRecord: true });
    wx.showLoading({ title: '正在上传录音...', mask: true });

    var cloudPath = 'voice-clone-samples/' + (userId || 'guest') + '/' + Date.now() + '.mp3';
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: tempFilePath,
      success: function(uploadRes) {
        var fileID = uploadRes.fileID;
        console.log('[ParentCenter] 录音上传成功，fileID:', fileID);

        dbService.createVoiceProfile({
          user_id: userId,
          voice_name: voiceName,
          voice_data: fileID,
          voice_features: {
            clone_model: 'mimo-v2.5-tts-voiceclone',
            sample_file_id: fileID,
            sample_cloud_path: cloudPath,
            created_at: new Date().toISOString()
          }
        }, function(err, success) {
          wx.hideLoading();
          _globalRecordResult = null;
          try { wx.removeStorageSync('parentCenterRecordResult'); } catch (e) {}
          if (success) {
            wx.showToast({ title: '声音克隆配置保存成功！', icon: 'success', duration: 2500 });
            that.setData({
              showSaveDialog: false,
              recordResult: null,
              saveName: '',
              saveInputFocus: false,
              isProcessingRecord: false
            });
            that.loadVoiceProfiles();
          } else {
            wx.showToast({ title: '保存失败', icon: 'none', duration: 2000 });
            that.setData({ isProcessingRecord: false });
          }
        });
      },
      fail: function(err) {
        wx.hideLoading();
        _globalRecordResult = null;
        try { wx.removeStorageSync('parentCenterRecordResult'); } catch (e) {}
        console.error('[ParentCenter] 录音上传失败:', err);
        wx.showToast({ title: '上传失败: ' + (err.errMsg || '未知错误'), icon: 'none' });
        that.setData({ isProcessingRecord: false });
      }
    });
  },

  handleCancelSave: function() {
    if (this.data.isProcessingRecord) return;
    _globalRecordResult = null;
    try { wx.removeStorageSync('parentCenterRecordResult'); } catch (e) {}
    this.setData({
      showSaveDialog: false,
      recordResult: null,
      saveName: '',
      saveInputFocus: false,
      isProcessingRecord: false
    });
  },

  checkLoginStatus: function() {
    var userId = wx.getStorageSync('userId');
    if (userId) {
      this.setData({ isGuest: false });
      this.loadVoiceProfiles();
    } else {
      this.setData({ isGuest: true, loading: false });
    }
  },

  loadVoiceProfiles: function() {
    var that = this;
    var userId = wx.getStorageSync('userId');
    if (!userId) {
      this.setData({ loading: false });
      return;
    }
    this.setData({ loading: true });
    dbService.getVoiceProfiles(userId, function(err, data) {
      var profiles = (data || []).map(function(item) {
        var formatted = Object.assign({}, item);
        formatted.id = item._id || item.id || '';
        if (item.created_at) {
          var d = new Date(item.created_at);
          formatted.created_at_display = (d.getMonth() + 1) + '月' + d.getDate() + '日';
        }
        return formatted;
      });
      that.setData({ voiceProfiles: profiles, loading: false });
    });
  },

  handleGoLogin: function() {
    wx.navigateTo({ url: '/pages/login/index' });
  },

  showInvitationCode: function() {
    this.setData({ showInvitationCodeModal: true });
  },

  handleCloseInvitationCode: function() {
    this.setData({ showInvitationCodeModal: false });
  },

  handleDeleteProfile: function(e) {
    var id = e.currentTarget.dataset.id;
    if (!id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    var that = this;
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个声音配置吗？',
      success: function(res) {
        if (res.confirm) {
          wx.showLoading({ title: '删除中...', mask: true });
          dbService.deleteVoiceProfile(id, function(err, success) {
            wx.hideLoading();
            if (success) {
              wx.showToast({ title: '删除成功', icon: 'success' });
              that.loadVoiceProfiles();
            } else {
              wx.showToast({ title: err?.message || '删除失败', icon: 'none' });
            }
          });
        }
      }
    });
  },

  handleToggleActive: function(e) {
    var profile = e.currentTarget.dataset.profile;
    if (!profile || !profile.id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    var that = this;
    wx.showLoading({ title: '操作中...', mask: true });
    dbService.updateVoiceProfile(profile.id, { is_active: !profile.is_active }, function(err, success) {
      wx.hideLoading();
      if (success) {
        wx.showToast({ title: profile.is_active ? '已停用' : '已启用', icon: 'success' });
        that.loadVoiceProfiles();
      } else {
        wx.showToast({ title: err?.message || '操作失败', icon: 'none' });
      }
    });
  },

  handleEditName: function(e) {
    var profile = e.currentTarget.dataset.profile;
    var that = this;
    this.setData({ editingProfile: profile, editName: profile.voice_name, showEditDialog: true, editInputFocus: false });
    setTimeout(function() {
      that.setData({ editInputFocus: true });
    }, 300);
  },

  onEditNameInput: function(e) {
    this.setData({ editName: e.detail.value });
  },

  handleConfirmEdit: function() {
    var that = this;
    if (!this.data.editName.trim()) {
      wx.showToast({ title: '请输入名称', icon: 'none' });
      return;
    }
    if (!this.data.editingProfile || !this.data.editingProfile.id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    wx.showLoading({ title: '保存中...', mask: true });
    dbService.updateVoiceProfile(this.data.editingProfile.id, { voice_name: this.data.editName.trim() }, function(err, success) {
      wx.hideLoading();
      if (success) {
        wx.showToast({ title: '修改成功', icon: 'success' });
        that.setData({ showEditDialog: false, editingProfile: null, editName: '' });
        that.loadVoiceProfiles();
      } else {
        wx.showToast({ title: err?.message || '修改失败', icon: 'none' });
      }
    });
  },

  handleCancelEdit: function() {
    this.setData({ showEditDialog: false, editingProfile: null, editName: '', editInputFocus: false });
  },

  handlePreviewVoice: function(e) {
    var voiceUrl = e.currentTarget.dataset.voice;
    if (!voiceUrl) return;
    var audio = wx.createInnerAudioContext();
    audio.src = voiceUrl;
    audio.onPlay(function() { wx.showToast({ title: '正在播放', icon: 'none', duration: 1000 }); });
    audio.onError(function() { wx.showToast({ title: '播放失败', icon: 'none', duration: 2000 }); });
    audio.play();
  },

  handleTestClone: function(e) {
    var profile = e.currentTarget.dataset.profile;
    if (!profile) return;

    // AI 设计出来的音色（voicedesign）没有录音样本，用音色描述来合成
    var isDesign = !!(profile.voice_features && profile.voice_features.clone_model === 'mimo-v2.5-tts-voicedesign');
    if (isDesign) {
      this.setData({
        cloneTestProfile: profile,
        cloneTestText: '小朋友你好呀，今天我给你讲一个关于小兔子的故事。',
        showCloneTestModal: true
      });
      return;
    }

    if (!profile.voice_data) {
      wx.showToast({ title: '该配置缺少音频样本', icon: 'none' });
      return;
    }
    this.setData({
      cloneTestProfile: profile,
      cloneTestText: '小朋友你好呀，我是妈妈，今天我给你讲一个关于小兔子的故事。',
      showCloneTestModal: true
    });
  },

  onCloneTestTextInput: function(e) {
    this.setData({ cloneTestText: e.detail.value });
  },

  handleCloseCloneTest: function() {
    if (this.data.cloneTestLoading) return;
    this.setData({ showCloneTestModal: false, cloneTestProfile: null, cloneTestText: '' });
  },

  handleStartCloneTest: function() {
    var that = this;
    var profile = this.data.cloneTestProfile;
    var text = (this.data.cloneTestText || '').trim();
    if (!text) {
      wx.showToast({ title: '请输入要合成的文本', icon: 'none' });
      return;
    }
    if (!profile) {
      wx.showToast({ title: '缺少声音配置', icon: 'none' });
      return;
    }

    var features = profile.voice_features || {};
    var isDesign = features.clone_model === 'mimo-v2.5-tts-voicedesign';
    var userId = wx.getStorageSync('userId') || '';

    if (!isDesign && !profile.voice_data) {
      wx.showToast({ title: '缺少音频样本', icon: 'none' });
      return;
    }

    this.setData({ cloneTestLoading: true });
    wx.showLoading({ title: isDesign ? '正在使用设计音色合成...' : '正在使用克隆音色合成...', mask: true });

    var task = isDesign
      ? voiceService.synthesizeVoiceDesign({
          description: features.design_prompt || profile.voice_name || '',
          text: text,
          saveToCloud: false,
          userId: userId
        })
      : voiceService.synthesizeWithClone({
          text: text,
          cloneAudioFileID: profile.voice_data,
          saveToCloud: false,
          userId: userId
        });

    task.then(function(result) {
      wx.hideLoading();
      that.setData({ cloneTestLoading: false });
      if (result && result.audioUrl) {
        var audio = wx.createInnerAudioContext();
        audio.src = result.audioUrl;
        audio.onPlay(function() {
          wx.showToast({ title: isDesign ? '正在播放设计音色' : '正在播放克隆语音', icon: 'none', duration: 2000 });
        });
        audio.onError(function(err) {
          wx.showToast({ title: '播放失败', icon: 'none' });
        });
        audio.play();
      } else {
        wx.showToast({ title: '合成结果为空', icon: 'none' });
      }
    }).catch(function(err) {
      wx.hideLoading();
      that.setData({ cloneTestLoading: false });
      wx.showToast({ title: '合成失败: ' + (err.message || '未知错误'), icon: 'none', duration: 3000 });
    });
  },

  /* ==================== AI 音色设计（MiMo VoiceDesign） ==================== */

  handleSelectDesignPreset: function(e) {
    var index = Number(e.currentTarget.dataset.index);
    var preset = this.data.voiceDesignPresets[index];
    if (!preset) return;
    this.setData({
      voiceDesignPresetIndex: index,
      voiceDesignDesc: preset.description || ''
    });
  },

  onVoiceDesignDescInput: function(e) {
    this.setData({ voiceDesignDesc: e.detail.value });
  },

  onVoiceDesignTextInput: function(e) {
    this.setData({ voiceDesignText: e.detail.value });
  },

  handleGenerateVoiceDesign: function() {
    var that = this;
    if (that.data.voiceDesignLoading) return;

    var desc = (that.data.voiceDesignDesc || '').trim();
    if (!desc) {
      wx.showToast({ title: '先描述一下你想要的声音吧', icon: 'none' });
      return;
    }

    var text = (that.data.voiceDesignText || '').trim() || '小朋友你好呀，今天我们来听一个好听的故事吧。';

    that.setData({ voiceDesignLoading: true, voiceDesignAudioUrl: '' });
    wx.showLoading({ title: 'AI 正在生成音色...', mask: true });

    voiceService.synthesizeVoiceDesign({
      description: desc,
      text: text,
      saveToCloud: true,
      userId: wx.getStorageSync('userId') || 'guest'
    }).then(function(res) {
      wx.hideLoading();
      that.setData({ voiceDesignLoading: false });
      if (res && res.audioUrl) {
        that.setData({ voiceDesignAudioUrl: res.audioUrl });
        that.playDesignAudio(res.audioUrl);
        wx.showToast({ title: '音色生成成功', icon: 'success' });
      } else {
        wx.showToast({ title: '音色生成结果为空', icon: 'none' });
      }
    }).catch(function(err) {
      wx.hideLoading();
      that.setData({ voiceDesignLoading: false });
      wx.showToast({ title: err.message || '音色生成失败', icon: 'none', duration: 3000 });
    });
  },

  playDesignAudio: function(url) {
    var that = this;
    if (!url) return;
    try {
      if (that._designAudio) {
        try { that._designAudio.stop(); that._designAudio.destroy(); } catch (e) {}
        that._designAudio = null;
      }
      var audio = wx.createInnerAudioContext();
      that._designAudio = audio;
      audio.src = url;
      audio.onPlay(function() { that.setData({ isDesignAudioPlaying: true }); });
      audio.onEnded(function() { that.setData({ isDesignAudioPlaying: false }); });
      audio.onStop(function() { that.setData({ isDesignAudioPlaying: false }); });
      audio.onError(function() {
        that.setData({ isDesignAudioPlaying: false });
        wx.showToast({ title: '播放失败', icon: 'none' });
      });
      audio.play();
    } catch (e) {
      console.warn('[ParentCenter] 播放音色试听失败:', e);
    }
  },

  handlePlayDesignAudio: function() {
    var that = this;
    var url = that.data.voiceDesignAudioUrl;
    if (!url) return;

    if (that._designAudio && that.data.isDesignAudioPlaying) {
      that._designAudio.pause();
      that.setData({ isDesignAudioPlaying: false });
      return;
    }
    if (that._designAudio && that._designAudio.src === url) {
      that._designAudio.play();
      return;
    }
    that.playDesignAudio(url);
  },

  handleSaveDesignedVoice: function() {
    var that = this;
    if (that.data.voiceDesignSaving) return;

    var desc = (that.data.voiceDesignDesc || '').trim();
    if (!desc) {
      wx.showToast({ title: '先描述一下你想要的声音吧', icon: 'none' });
      return;
    }

    var userId = wx.getStorageSync('userId');
    if (!userId) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }

    var preset = that.data.voiceDesignPresets[that.data.voiceDesignPresetIndex];
    var name = preset ? (preset.name + '（AI设计）') : ('AI设计音色·' + (desc.length > 10 ? desc.substring(0, 10) + '…' : desc));

    that.setData({ voiceDesignSaving: true });

    dbService.createVoiceProfile({
      user_id: userId,
      voice_name: name,
      voice_data: '',
      voice_features: {
        clone_model: 'mimo-v2.5-tts-voicedesign',
        design_prompt: desc,
        preview_audio_url: that.data.voiceDesignAudioUrl || '',
        preview_text: that.data.voiceDesignText || '',
        created_at: new Date().toISOString()
      }
    }, function(err, success) {
      that.setData({ voiceDesignSaving: false });
      if (success) {
        wx.showToast({ title: '音色已保存到我的声音', icon: 'success' });
        that.loadVoiceProfiles();
      } else {
        wx.showToast({ title: '保存失败，请重试', icon: 'none' });
      }
    });
  },

  handleAnalyticsReports: function() {
    wx.navigateTo({ url: '/pages/analytics-reports/index' });
  },

  handleAnalyticsConfig: function() {
    wx.navigateTo({ url: '/pages/analytics-config/index' });
  },

  handleGoVoiceClone: function() { wx.navigateTo({ url: '/pages/voice-clone/index' }); },
  handleGoVoiceDesign: function() { wx.navigateTo({ url: '/pages/voice-design/index' }); },
  handleParentControl: function() {
    wx.navigateTo({ url: '/pages/parent-control/index' });
  },

  stopPropagation: function() {},
  noop: function() {}
});

if (_recorderManager) {
  _recorderManager.onStart(function() {
    var pages = getCurrentPages();
    var page = pages[pages.length - 1];
    if (page && page.route === 'pages/parent-center/index') {
      page.setData({ isRecording: true, recordingDuration: 0 });
      if (_globalRecordingTimer) clearInterval(_globalRecordingTimer);
      _globalRecordingTimer = setInterval(function() {
        if (page && page.route === 'pages/parent-center/index') {
          page.setData({ recordingDuration: page.data.recordingDuration + 1 });
        }
      }, 1000);
    }
  });

  _recorderManager.onStop(function(res) {
    console.log('[ParentCenter] 全局录音结束:', res);
    if (_globalRecordingTimer) {
      clearInterval(_globalRecordingTimer);
      _globalRecordingTimer = null;
    }
    if (res.tempFilePath) {
      _globalRecordResult = {
        tempFilePath: res.tempFilePath,
        duration: res.duration,
        fileSize: res.fileSize
      };
      try {
        wx.setStorageSync('parentCenterRecordResult', _globalRecordResult);
      } catch (e) {}
    }
    var pages = getCurrentPages();
    var page = pages[pages.length - 1];
    if (page && page.route === 'pages/parent-center/index') {
      page.setData({ isRecording: false, recordingDuration: 0 });
      if (_globalRecordResult && _globalRecordResult.tempFilePath) {
        page.setData({
          recordResult: _globalRecordResult,
          showStoryReadingModal: false,
          saveName: '',
          saveInputFocus: false,
          showSaveDialog: true
        });
        setTimeout(function() {
          page.setData({ saveInputFocus: true });
        }, 300);
      }
    }
  });

  _recorderManager.onError(function(err) {
    console.error('[ParentCenter] 全局录音错误:', err);
    if (_globalRecordingTimer) {
      clearInterval(_globalRecordingTimer);
      _globalRecordingTimer = null;
    }
    var pages = getCurrentPages();
    var page = pages[pages.length - 1];
    if (page && page.route === 'pages/parent-center/index') {
      page.setData({ isRecording: false, recordingDuration: 0 });
    }
    var errMsg = (err && err.errMsg) || '未知错误';
    var userMsg = '录音功能暂时不可用';
    if (isPcPlatform()) {
      userMsg = 'Windows / Mac 电脑版微信暂不支持录音功能，请在手机上打开小程序使用声音克隆。';
    } else if (errMsg.indexOf('Failed to fetch') >= 0) {
      userMsg = '录音设备初始化失败，请检查麦克风是否被其他程序占用，或尝试重启微信后重试。';
    } else if (errMsg.indexOf('auth') >= 0 || errMsg.indexOf('permission') >= 0) {
      userMsg = '录音权限获取失败，请在系统设置中授权微信使用麦克风。';
    } else {
      userMsg = '录音失败，请检查麦克风是否可用后重试。';
    }
    wx.showModal({
      title: '录音失败',
      content: userMsg,
      showCancel: false,
      confirmText: '知道了'
    });
  });
}
