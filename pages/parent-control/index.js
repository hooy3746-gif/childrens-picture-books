Page({
  data: {
    dailyLimit: 60,
    bedtime: '21:00',
    ageFilter: '6-8岁',
    studyTimeLimit: false,
    disableAIGeneration: false,
    favoritesOnly: false,
    usageReminder: true,
    bedtimeReminder: true,
    weeklyReport: true
  },

  onToggle(e) {
    const key = e.currentTarget.dataset.key;
    const value = e.detail.value;
    this.setData({ [key]: value });
  }
});
