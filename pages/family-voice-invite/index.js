Page({
  data: {
    invitedMembers: []
  },

  onLoad() {
    this.loadInvitedMembers();
  },

  loadInvitedMembers() {
    this.setData({ invitedMembers: [] });
  },

  shareInvite() {
    wx.showShareMenu({ withShareTicket: true });
    wx.showToast({ title: '请点击右上角分享', icon: 'none' });
  },

  copyLink() {
    wx.setClipboardData({
      data: 'https://aistoryteller.com/voice-invite/abc123',
      success: () => {
        wx.showToast({ title: '链接已复制', icon: 'success' });
      }
    });
  }
});
