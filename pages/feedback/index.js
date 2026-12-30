Page({
  data: {
    selectedType: 'bug',
    content: '',
    contact: '',
    feedbackTypes: [
      { label: '功能问题', value: 'bug' },
      { label: '内容建议', value: 'content' },
      { label: '体验优化', value: 'ux' },
      { label: '合作咨询', value: 'cooperation' },
      { label: '其他', value: 'other' }
    ]
  },

  get canSubmit() {
    return this.data.content.trim().length > 0;
  },

  selectType(e) {
    this.setData({ selectedType: e.currentTarget.dataset.type });
  },

  onInputContent(e) {
    this.setData({ content: e.detail.value });
  },

  onInputContact(e) {
    this.setData({ contact: e.detail.value });
  },

  submitFeedback() {
    if (!this.data.content.trim()) {
      wx.showToast({ title: '请填写反馈内容', icon: 'none' });
      return;
    }
    wx.showToast({ title: '提交成功，感谢反馈！', icon: 'success' });
    this.setData({ content: '', contact: '' });
  }
});
