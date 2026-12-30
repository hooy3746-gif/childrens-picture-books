Page({
  data: {
    inputText: '从前有座山，山里有个小村庄...',
    selectedVoice: 'child_female',
    isPlaying: false,
    voices: [
      { id: 'child_female', name: '女童声' },
      { id: 'child_male', name: '男童声' },
      { id: 'adult_female', name: '女声' },
      { id: 'adult_male', name: '男声' },
      { id: 'warm', name: '温暖声' }
    ]
  },

  onInputText(e) {
    this.setData({ inputText: e.detail.value });
  },

  selectVoice(e) {
    this.setData({ selectedVoice: e.currentTarget.dataset.id });
  },

  playTTS() {
    if (!this.data.inputText.trim()) {
      wx.showToast({ title: '请输入文本', icon: 'none' });
      return;
    }
    this.setData({ isPlaying: true });
    // 调用TTS API
    setTimeout(() => {
      this.setData({ isPlaying: false });
    }, 5000);
  },

  stopTTS() {
    this.setData({ isPlaying: false });
  }
});
