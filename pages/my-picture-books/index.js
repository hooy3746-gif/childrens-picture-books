const dbService = require('../../utils/db-service.js');

Page({
  data: {
    books: [],
    filteredBooks: [],
    activeTab: 'all',
    videoCount: 0,
    loading: true
  },

  onShow() {
    this.loadBooks();
  },

  // 检查图片URL是否安全
  isSafeImageUrl: function (url) {
    if (!url) return false;
    // 过滤本地临时文件路径
    if (url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost') || url.includes('__tmp__')) {
      return false;
    }
    // 过滤无效的协议
    if (!url.startsWith('http://') && !url.startsWith('https://') && !url.startsWith('cloud://')) {
      return false;
    }
    return true;
  },

  // 获取备用图片
  getFallbackImage: function (index) {
    var fallbackImages = [
      'https://miaoda-site-img.cdn.bcebos.com/images/8c7a7489-b04c-49f5-88f1-07ce36833771.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/74b4c7e3-dffc-4983-a6b8-9e733aa56c2d.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/277bdc36-1117-4af3-aab7-f48f24106a47.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/09dac278-3ab7-4890-b4e0-0f608cfd40be.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/3381caed-98b4-4b89-bf5e-c4a2fd0d10e9.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/415c8653-cb04-4cbf-834c-ee4f0c16a5d4.jpg',
      'https://miaoda-site-img.cdn.bcebos.com/images/ccfd5613-a60c-4a2b-9b9f-a36014f60329.jpg'
    ];
    return fallbackImages[index % fallbackImages.length];
  },

  async loadBooks() {
    const userId = wx.getStorageSync('userId');
    if (!userId) return;
    
    this.setData({ loading: true });
    
    try {
      const books = await dbService.getUserPictureBooks(userId);
      
      // 处理和修复图片URL，确保安全性
      const processedBooks = books.map((book, index) => {
        const safeBook = { ...book };
        // 视频绘本：video_urls 数组有内容即为视频绘本
        safeBook.hasVideo = !!(book.video_urls && book.video_urls.length > 0);
        safeBook.videoCount = book.video_urls ? book.video_urls.length : 0;
        // 确保有封面图片字段 - 注意这里是cover_url还是cover_image
        const coverField = safeBook.cover_url || safeBook.cover_image || '';
        
        if (coverField && !this.isSafeImageUrl(coverField)) {
          console.log('[我的绘本] 替换无效图片:', coverField);
          safeBook.cover_url = this.getFallbackImage(index);
        } else if (!coverField) {
          safeBook.cover_url = this.getFallbackImage(index);
        } else {
          // 确保有cover_url字段
          safeBook.cover_url = coverField;
        }
        
        return safeBook;
      });

      // 有视频的绘本排前面
      processedBooks.sort(function (a, b) { return (b.hasVideo ? 1 : 0) - (a.hasVideo ? 1 : 0); });
      const videoCount = processedBooks.filter(function (b) { return b.hasVideo; }).length;
      const activeTab = this.data.activeTab;
      const filteredBooks = activeTab === 'video'
        ? processedBooks.filter(function (b) { return b.hasVideo; })
        : processedBooks;

      this.setData({
        books: processedBooks,
        filteredBooks: filteredBooks,
        videoCount: videoCount,
        loading: false
      });

    } catch (error) {
      console.error('[我的绘本] 加载绘本失败:', error);
      this.setData({ loading: false });
    }
  },

  // 切换 tab：全部 / 视频绘本
  switchTab(e) {
    var tab = e.currentTarget.dataset.tab || 'all';
    if (tab === this.data.activeTab) return;
    var books = this.data.books || [];
    var filteredBooks = tab === 'video' ? books.filter(function (b) { return b.hasVideo; }) : books;
    this.setData({ activeTab: tab, filteredBooks: filteredBooks });
  },

  goBack() {
    wx.navigateBack();
  },

  goToCreate() {
    wx.navigateTo({ url: '/pages/picture-book-generator/index' });
  },

  viewBook(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/picture-book-detail/index?id=' + id });
  },

  // 图片加载失败处理 - 备用图片逻辑
  onImageError(e) {
    var index = e.currentTarget.dataset.index;
    var errId = e.currentTarget.dataset.id;
    var books = this.data.books;
    // filteredBooks 下标可能与 books 不一致，按 id 定位
    if (errId) {
      for (var i = 0; i < books.length; i++) {
        if (books[i].id === errId) { index = i; break; }
      }
    }
    
    if (books && books[index]) {
      console.log('[我的绘本] 封面图片加载失败，使用备用图片:', index);
      // 标记该图片出错，避免循环重试
      books[index]._imageError = true;
      books[index].cover_url = this.getFallbackImage(index);

      var activeTab = this.data.activeTab;
      var filteredBooks = activeTab === 'video' ? books.filter(function (b) { return b.hasVideo; }) : books;
      this.setData({ books: books, filteredBooks: filteredBooks });
    }
  },

  deleteBook(e) {
    var id = e.currentTarget.dataset.id;
    
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这本绘本吗？删除后无法恢复。',
      confirmColor: '#EF4444',
      success: async (res) => {
        if (res.confirm) {
          try {
            await dbService.deletePictureBook(id);
            wx.showToast({ title: '删除成功', icon: 'success' });
            this.loadBooks();
          } catch (error) {
            console.error('[我的绘本] 删除失败:', error);
            wx.showToast({ title: '删除失败', icon: 'none' });
          }
        }
      }
    });
  }
});
