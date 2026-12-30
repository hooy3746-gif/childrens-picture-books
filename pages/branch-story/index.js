Page({
  data: {
    currentNode: {
      content: '小熊走进了森林深处，突然听到了一阵哭声...'
    },
    branches: [
      { id: 1, title: '跟着哭声走', description: '小熊决定跟着哭声，看看是谁在哭', selected: false },
      { id: 2, title: '躲起来观察', description: '小熊决定先躲起来，观察一下情况', selected: false },
      { id: 3, title: '大声呼喊', description: '小熊大声问：是谁在哭呀？', selected: false }
    ],
    selectedBranchId: null
  },

  selectBranch(e) {
    const id = e.currentTarget.dataset.id;
    const branches = this.data.branches.map(b => ({ ...b, selected: b.id === id }));
    this.setData({ branches, selectedBranchId: id });
  },

  continueStory() {
    if (!this.data.selectedBranchId) {
      wx.showToast({ title: '请选择一个分支', icon: 'none' });
      return;
    }
    wx.showToast({ title: '故事继续中...', icon: 'success' });
  }
});
