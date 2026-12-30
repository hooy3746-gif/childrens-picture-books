const dbService = require('../../utils/db-service.js');

Page({
  data: {
    achievements: [],
    filteredAchievements: [],
    loading: true,
    selectedCategory: 'all',
    unlockedCount: 0,
    totalCount: 0,
    completionRate: 0,
    categories: [
      { key: 'all', name: '全部', icon: 'view-grid' },
      { key: 'reading_habit', name: '阅读习惯', icon: 'book-open-variant' },
      { key: 'reading_detail', name: '阅读细节', icon: 'magnify' },
      { key: 'reading_advanced', name: '阅读进阶', icon: 'chart-line' },
      { key: 'interaction', name: '互动参与', icon: 'account-group' },
      { key: 'hardware', name: '硬件联动', icon: 'robot' },
      { key: 'aigc_creation', name: 'AIGC创作', icon: 'creation' },
      { key: 'aigc_fun', name: 'AIGC趣味', icon: 'palette-swatch' },
      { key: 'parent_child', name: '亲子互动', icon: 'account-heart' },
      { key: 'theme_exploration', name: '主题探索', icon: 'compass' },
      { key: 'theme_reading', name: '主题阅读', icon: 'book-multiple' },
      { key: 'social', name: '社交互动', icon: 'share-variant' },
      { key: 'hands_on', name: '动手实践', icon: 'hand-heart' },
      { key: 'growth', name: '成长进阶', icon: 'trophy' },
      { key: 'ultimate', name: '终极荣誉', icon: 'crown' }
    ],
    userId: ''
  },

  onShow() {
    this.loadAchievements();
  },

  async loadAchievements() {
    const userId = wx.getStorageSync('userId');
    if (!userId) {
      this.setData({ loading: false });
      return;
    }

    this.setData({ loading: true });
    try {
      const data = await dbService.getAchievementsWithProgress(userId);
      
      const unlockedCount = data.filter(a => a.is_unlocked).length;
      const totalCount = data.length;
      const completionRate = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;

      // 格式化解锁时间
      const processed = data.map(a => {
        if (a.is_unlocked && a.unlocked_at) {
          const d = new Date(a.unlocked_at);
          a.unlocked_date = `${d.getMonth() + 1}月${d.getDate()}日`;
        }
        return a;
      });

      this.setData({
        achievements: processed,
        filteredAchievements: processed,
        unlockedCount,
        totalCount,
        completionRate,
        loading: false
      });
    } catch (error) {
      console.error('加载成就失败:', error);
      wx.showToast({ title: '加载失败', icon: 'none' });
      this.setData({ loading: false });
    }
  },

  // 图片加载失败处理
  onImageError(e) {
    var index = e.currentTarget.dataset.index;
    console.log('[成就] 勋章图片加载失败:', index);
  },

  onSelectCategory(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ selectedCategory: key });

    const filtered = key === 'all'
      ? this.data.achievements
      : this.data.achievements.filter(a => a.category === key);

    this.setData({ filteredAchievements: filtered });
  }
});
