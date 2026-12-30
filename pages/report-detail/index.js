Page({
  data: {
    report: {
      title: '第15周阅读报告',
      date: '2024-01-15',
      storiesCount: 5,
      totalMinutes: 120,
      activeDays: 6,
      newBadges: 2,
      abilities: [
        { name: '理解能力', score: 85 },
        { name: '记忆力', score: 78 },
        { name: '想象力', score: 92 },
        { name: '表达能力', score: 75 },
        { name: '专注力', score: 80 }
      ],
      trend: '本周阅读表现良好，相比上周阅读量增加20%，理解能力有明显提升。',
      suggestions: [
        '建议每天保持30分钟以上的阅读时间',
        '可以尝试让孩子复述故事内容',
        '适当增加故事难度，挑战更高水平'
      ]
    }
  },

  onLoad(options) {
    if (options.id) {
      this.loadReport(options.id);
    }
  },

  loadReport(id) {
    // 加载报告详情
  }
});
