Page({
  data: {
    isRecording: false,
    recordTime: '00:00',
    recordName: '',
    storyText: ''
  },

  onInputName(e) {
    this.setData({ recordName: e.detail.value });
  },

  onInputText(e) {
    this.setData({ storyText: e.detail.value });
  },

  toggleRecording() {
    if (this.data.isRecording) {
      this.stopRecording();
    } else {
      this.startRecording();
    }
  },

  startRecording() {
    this.setData({ isRecording: true, recordTime: '00:00' });
    this.timer = setInterval(() => {
      const sec = this.data.recordTime.split(':');
      let total = parseInt(sec[0]) * 60 + parseInt(sec[1]) + 1;
      const m = String(Math.floor(total / 60)).padStart(2, '0');
      const s = String(total % 60).padStart(2, '0');
      this.setData({ recordTime: `${m}:${s}` });
    }, 1000);
  },

  stopRecording() {
    clearInterval(this.timer);
    this.setData({ isRecording: false });
  },

  playRecording() {
    wx.showToast({ title: '播放录音', icon: 'none' });
  },

  saveRecording() {
    wx.showToast({ title: '保存成功', icon: 'success' });
  },

  submitRecording() {
    wx.showToast({ title: '提交成功', icon: 'success' });
  }
});
