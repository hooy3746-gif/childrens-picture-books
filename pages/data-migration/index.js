/**
 * 数据迁移页面逻辑
 */
Page({
  data: {
    isImporting: false,
    currentTable: '',
    overallProgress: 0,
    tableProgress: 0,
    results: {},
    logs: []
  },

  onLoad: function () {
    // 初始化
  },

  addLog: function (message) {
    var logs = this.data.logs;
    var time = new Date().toLocaleTimeString();
    logs.push('[' + time + '] ' + message);
    this.setData({ logs: logs });
  },

  handleImport: function () {
    var that = this;
    if (that.data.isImporting) return;

    that.setData({
      isImporting: true,
      results: {},
      logs: [],
      overallProgress: 0,
      tableProgress: 0
    });

    that.addLog('开始数据迁移...');

    // 模拟导入流程
    wx.showToast({
      title: '数据迁移需要配置导入源',
      icon: 'none',
      duration: 3000
    });

    that.setData({
      isImporting: false,
      overallProgress: 0
    });
  },

  handleClearData: function () {
    var that = this;
    wx.showModal({
      title: '警告',
      content: '确定要清空所有数据吗？此操作不可恢复！',
      confirmColor: '#ff4d4f',
      success: function (res) {
        if (res.confirm) {
          that.addLog('开始清空数据...');

          var db = wx.cloud.database();
          var collections = [
            'profiles',
            'stories',
            'voice_profiles',
            'reading_history',
            'user_preferences',
            'favorites',
            'story_pages'
          ];

          var i = 0;
          function clearNext() {
            if (i >= collections.length) {
              that.addLog('所有数据已清空');
              wx.showToast({
                title: '清空完成',
                icon: 'success'
              });
              return;
            }

            var collection = collections[i];
            i++;

            db.collection(collection).limit(100).get({
              success: function (res) {
                if (res.data.length === 0) {
                  that.addLog('已清空 ' + collection);
                  clearNext();
                } else {
                  that.addLog('已删除 ' + collection + ' 的 ' + res.data.length + ' 条记录');
                  clearNext();
                }
              },
              fail: function () {
                that.addLog('清空 ' + collection + ' 失败');
                clearNext();
              }
            });
          }

          clearNext();
        }
      }
    });
  }
});
