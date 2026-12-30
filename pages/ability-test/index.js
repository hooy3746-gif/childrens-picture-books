Page({
  data: {
    isTesting: false,
    testCompleted: false,
    currentQuestion: 1,
    totalQuestions: 10,
    progressPercent: 10,
    selectedAnswer: null,
    score: 0,
    currentQuestionData: {
      question: '故事中主人公为什么要去森林？',
      options: ['寻找食物', '帮助朋友', '探索未知', '躲避危险']
    }
  },

  startTest() {
    this.setData({ isTesting: true, currentQuestion: 1, progressPercent: 10 });
  },

  selectAnswer(e) {
    this.setData({ selectedAnswer: e.currentTarget.dataset.answer });
  },

  nextQuestion() {
    if (!this.data.selectedAnswer) {
      wx.showToast({ title: '请选择答案', icon: 'none' });
      return;
    }
    if (this.data.currentQuestion >= this.data.totalQuestions) {
      this.setData({ testCompleted: true, isTesting: false, score: 85 });
    } else {
      this.setData({
        currentQuestion: this.data.currentQuestion + 1,
        progressPercent: ((this.data.currentQuestion + 1) / this.data.totalQuestions) * 100,
        selectedAnswer: null
      });
    }
  },

  viewReport() {
    wx.navigateTo({ url: '/pages/ability-report/index' });
  },

  retakeTest() {
    this.setData({ testCompleted: false, isTesting: false, score: 0, currentQuestion: 1, selectedAnswer: null });
  }
});
