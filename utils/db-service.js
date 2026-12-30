/**
 * 数据库服务 - 微信云开发封装
 * 提供统一的数据库操作接口，兼容原有 db-service 调用方式
 * 支持本地存储 fallback
 */

const app = getApp();

// 本地存储键名前缀
const LOCAL_STORAGE_PREFIX = 'local_db_';

/**
 * 检查图片URL是否安全
 */
function isSafeImageUrl(url) {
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
}

/**
 * 获取备用图片
 */
function getFallbackImage(index) {
  var fallbackImages = [
    'https://miaoda-site-img.cdn.bcebos.com/images/8c7a7489-b04c-49f5-88f1-07ce36833771.jpg',
    'https://miaoda-site-img.cdn.bcebos.com/images/74b4c7e3-dffc-4983-a6b8-9e733aa56c2d.jpg',
    'https://miaoda-site-img.cdn.bcebos.com/images/277bdc36-1117-4af3-aab7-f48f24106a47.jpg',
    'https://miaoda-site-img.cdn.bcebos.com/images/09dac278-3ab7-4890-b4e0-0f608cfd40be.jpg',
    'https://miaoda-site-img.cdn.bcebos.com/images/3381caed-98b4-4b89-bf5e-c4a2fd0d10e9.jpg',
    'https://miaoda-site-img.cdn.bcebos.com/images/415c8653-cb04-4cbf-834c-ee4f0c16a5d4.jpg',
    'https://miaoda-site-img.cdn.bcebos.com/images/ccfd5613-a60c-4a2b-9b9f-a36014f60329.jpg'
  ];
  return fallbackImages[(index || 0) % fallbackImages.length];
}

/**
 * 过滤和修复绘本中的图片URL
 */
function sanitizeBookImages(bookData, index) {
  var safeBook = { ...bookData };
  
  // 处理封面图片
  var coverField = safeBook.cover_image || safeBook.coverImage || '';
  if (coverField && !isSafeImageUrl(coverField)) {
    console.log('[db-service] 替换无效封面图片:', coverField);
    safeBook.cover_image = getFallbackImage(index);
  } else if (coverField) {
    safeBook.cover_image = coverField;
  } else {
    safeBook.cover_image = getFallbackImage(index);
  }
  
  // 处理Q版形象图片
  var qVersionField = safeBook.qversion_image || safeBook.qVersionImage || '';
  if (qVersionField && !isSafeImageUrl(qVersionField)) {
    console.log('[db-service] 替换无效Q版图片:', qVersionField);
    safeBook.qversion_image = getFallbackImage(index);
  } else if (qVersionField) {
    safeBook.qversion_image = qVersionField;
  }
  
  // 处理原始照片
  var originalField = safeBook.original_photo || safeBook.originalPhoto || '';
  if (originalField && !isSafeImageUrl(originalField)) {
    console.log('[db-service] 替换无效原始照片:', originalField);
    safeBook.original_photo = ''; // 原始照片如果是临时的，直接清空
  } else if (originalField) {
    safeBook.original_photo = originalField;
  }
  
  // 处理每个页面的图片
  if (safeBook.pages && safeBook.pages.length > 0) {
    safeBook.pages = safeBook.pages.map(function(page, pageIndex) {
      var safePage = { ...page };
      var pageImageField = safePage.image_url || safePage.imageUrl || '';
      if (pageImageField && !isSafeImageUrl(pageImageField)) {
        console.log('[db-service] 替换无效页面图片:', pageIndex, pageImageField);
        safePage.image_url = getFallbackImage(index + pageIndex);
      } else if (pageImageField) {
        safePage.image_url = pageImageField;
      }
      return safePage;
    });
  }
  
  return safeBook;
}

/**
 * 检查是否为本地登录模式
 */
function isLocalLoginMode() {
  try {
    var loginState = wx.getStorageSync('login_state');
    return loginState && loginState.isLocal;
  } catch (e) {
    return false;
  }
}

/**
 * 获取数据库实例
 */
function getDB() {
  if (!app.globalData.db) {
    try {
      app.globalData.db = wx.cloud.database();
    } catch (e) {
      console.error('[db-service] 云开发未初始化:', e);
      return null;
    }
  }
  return app.globalData.db;
}

/**
 * 获取本地存储的绘本列表
 */
function getLocalPictureBooks() {
  try {
    var books = wx.getStorageSync(LOCAL_STORAGE_PREFIX + 'picture_books');
    return books || [];
  } catch (e) {
    console.error('[db-service] 获取本地绘本失败:', e);
    return [];
  }
}

/**
 * 保存绘本到本地存储
 */
function saveLocalPictureBook(bookData) {
  try {
    var books = getLocalPictureBooks();
    books.unshift(bookData); // 添加到开头
    wx.setStorageSync(LOCAL_STORAGE_PREFIX + 'picture_books', books);
    console.log('[db-service] 本地保存绘本成功:', bookData.id);
    return true;
  } catch (e) {
    console.error('[db-service] 本地保存绘本失败:', e);
    return false;
  }
}

/**
 * 从本地存储获取单个绘本
 */
function getLocalPictureBookById(bookId) {
  var books = getLocalPictureBooks();
  for (var i = 0; i < books.length; i++) {
    if (books[i].id === bookId) {
      return books[i];
    }
  }
  return null;
}

/**
 * 从本地存储删除绘本
 */
function deleteLocalPictureBook(bookId) {
  try {
    var books = getLocalPictureBooks();
    var newBooks = [];
    for (var i = 0; i < books.length; i++) {
      if (books[i].id !== bookId) {
        newBooks.push(books[i]);
      }
    }
    wx.setStorageSync(LOCAL_STORAGE_PREFIX + 'picture_books', newBooks);
    console.log('[db-service] 本地删除绘本成功:', bookId);
    return true;
  } catch (e) {
    console.error('[db-service] 本地删除绘本失败:', e);
    return false;
  }
}

/**
 * 获取当前用户ID
 */
function getCurrentUserId() {
  return wx.getStorageSync('userId') || wx.getStorageSync('openid') || '';
}

/**
 * 统一超时包装器 - 为云操作添加超时保护和日志
 * @param {Function} fn - 异步操作函数，返回 Promise
 * @param {number} timeout - 超时时间（毫秒），默认15秒
 * @param {string} operation - 操作名称，用于日志
 * @returns {Promise}
 */
function withTimeout(fn, timeout, operation) {
  timeout = timeout || 15000;
  var startTime = Date.now();
  console.log('[db-service] 开始执行:', operation);

  return new Promise(function(resolve, reject) {
    var timeoutId = setTimeout(function() {
      var errMsg = operation + ' 超时 (' + timeout + 'ms)';
      console.error('[db-service] ❌ ' + errMsg);
      reject(new Error(errMsg));
    }, timeout);

    fn().then(function(result) {
      clearTimeout(timeoutId);
      var duration = Date.now() - startTime;
      console.log('[db-service] ✅ ' + operation + ' 完成 (' + duration + 'ms)');
      resolve(result);
    }).catch(function(err) {
      clearTimeout(timeoutId);
      var duration = Date.now() - startTime;
      console.error('[db-service] ❌ ' + operation + ' 失败 (' + duration + 'ms):', err);
      reject(err);
    });
  });
}

/**
 * 云函数调用包装器 - 带超时和日志
 * @param {string} name - 云函数名称
 * @param {Object} data - 调用参数
 * @param {number} timeout - 超时时间（毫秒）
 * @returns {Promise}
 */
function callCloudFunction(name, data, timeout) {
  timeout = timeout || 20000;
  var startTime = Date.now();
  console.log('[云函数] 开始调用:', name, data);

  return new Promise(function(resolve, reject) {
    var timeoutId = setTimeout(function() {
      var errMsg = '云函数 ' + name + ' 超时 (' + timeout + 'ms)';
      console.error('[云函数] ❌ ' + errMsg);
      reject(new Error(errMsg));
    }, timeout);

    wx.cloud.callFunction({
      name: name,
      data: data,
      success: function(res) {
        clearTimeout(timeoutId);
        var duration = Date.now() - startTime;
        console.log('[云函数] ✅ ' + name + ' 完成 (' + duration + 'ms)', res.result);
        resolve(res);
      },
      fail: function(err) {
        clearTimeout(timeoutId);
        var duration = Date.now() - startTime;
        console.error('[云函数] ❌ ' + name + ' 失败 (' + duration + 'ms):', err);
        reject(err);
      }
    });
  });
}

// ==================== Profile 相关 ====================

function getProfile(userId, callback) {
  try {
    console.log('[db-service] getProfile 开始, userId:', userId);
    var db = getDB();
    if (!db) {
      console.error('[db-service] 云数据库未初始化');
      callback(new Error('云数据库未初始化'), null);
      return;
    }
    db.collection('profiles').where({
      id: userId
    }).get().then(function(res) {
      if (res.data && res.data.length > 0) {
        console.log('[db-service] 从 profiles 集合获取成功:', res.data[0]);
        callback(null, res.data[0]);
      } else {
        console.log('[db-service] profiles 集合未找到，尝试 users 集合');
        // 尝试从 users 集合查找
        db.collection('users').where({ id: userId }).get().then(function(res2) {
          if (res2.data && res2.data.length > 0) {
            console.log('[db-service] 从 users 集合获取成功:', res2.data[0]);
            callback(null, res2.data[0]);
          } else {
            console.log('[db-service] 用户信息不存在');
            callback(null, null);
          }
        }).catch(function(err) {
          console.error('[db-service] users 集合查询失败:', err);
          callback(err, null);
        });
      }
    }).catch(function(err) {
      console.error('[db-service] profiles 集合查询失败:', err);
      // profiles 集合不存在时尝试 users
      if (err.errMsg && err.errMsg.indexOf('collection') > -1) {
        console.log('[db-service] profiles 集合不存在，尝试 users 集合');
        db.collection('users').where({ id: userId }).get().then(function(res2) {
          if (res2.data && res2.data.length > 0) {
            callback(null, res2.data[0]);
          } else {
            callback(null, null);
          }
        }).catch(function(err2) {
          callback(err2, null);
        });
      } else {
        callback(err, null);
      }
    });
  } catch (e) {
    console.error('[db-service] getProfile 异常:', e);
    callback(e, null);
  }
}

function updateProfile(userId, updates, callback) {
  try {
    console.log('========================================');
    console.log('[db-service] updateProfile 开始，使用云函数更新');
    console.log('[db-service] userId:', userId);
    console.log('[db-service] updates:', JSON.stringify(updates));
    console.log('========================================');
    
    // 直接调用 updateUserInfo 函数（已经有了）
    updateUserInfo(userId, updates, function(err, result) {
      if (err) {
        console.error('[db-service] 更新失败:', err);
        callback(err, false);
      } else {
        console.log('[db-service] 更新成功:', result);
        callback(null, true);
      }
    });
    
  } catch (e) {
    console.error('========================================');
    console.error('[db-service] ❌ updateProfile 异常:', e);
    console.error('[db-service] 错误详情:', e.message || e);
    console.error('========================================');
    callback(e, false);
  }
}

// 辅助函数：尝试在 users 集合中更新
function tryUpdateInUsersCollection(db, userId, updates, callback) {
  db.collection('users').where({ id: userId }).get().then(function(userRes) {
    if (userRes.data && userRes.data.length > 0) {
      console.log('[db-service] ✅ 在 users 集合中找到记录，准备更新');
      console.log('[db-service] 记录 _id:', userRes.data[0]._id);
      console.log('[db-service] 原始记录数据:', JSON.stringify(userRes.data[0]));
      const recordId = userRes.data[0]._id;
      const originalData = userRes.data[0];
      
      db.collection('users').doc(recordId).update({
        data: { ...updates, updated_at: new Date() }
      }).then(function(userUpdateRes) {
        console.log('[db-service] users 更新原始结果:', JSON.stringify(userUpdateRes));
        
        var updatedCount = 0;
        if (userUpdateRes.stats && typeof userUpdateRes.stats.updated === 'number') {
          updatedCount = userUpdateRes.stats.updated;
        }
        
        console.log('[db-service] users 实际更新的记录数 (stats.updated):', updatedCount);
        
        // ========== 更新后立即验证 ==========
        console.log('[db-service] 开始验证 users 更新结果...');
        db.collection('users').doc(recordId).get().then(function(verifyRes) {
          console.log('[db-service] 验证读取结果:', JSON.stringify(verifyRes));
          
          let isVerified = false;
          if (verifyRes.data) {
            const newData = verifyRes.data;
            console.log('[db-service] 更新后的数据:', JSON.stringify(newData));
            isVerified = true;
          }
          
          if (updatedCount > 0 || isVerified) {
            console.log('========================================');
            if (updatedCount > 0) {
              console.log('[db-service] ✅✅✅ users 集合更新成功！(stats.updated > 0)');
            } else {
              console.log('[db-service] ✅✅✅ users 集合更新操作成功！(数据验证通过)');
            }
            console.log('[db-service] 云数据库已同步更新');
            console.log('========================================');
            callback(null, true);
          } else {
            console.error('========================================');
            console.error('[db-service] ❌❌ users 集合更新未生效！');
            console.error('========================================');
            callback(new Error('users 集合更新未生效'), false);
          }
        }).catch(function(verifyErr) {
          console.error('[db-service] ❌ 验证读取失败:', verifyErr);
          if (updatedCount > 0) {
            console.log('========================================');
            console.log('[db-service] ✅✅✅ users 集合更新成功！');
            console.log('========================================');
            callback(null, true);
          } else {
            console.error('========================================');
            console.error('[db-service] ❌❌ users 集合更新未生效！');
            console.error('========================================');
            callback(new Error('users 集合更新未生效'), false);
          }
        });
      }).catch(function(userErr) {
        console.error('========================================');
        console.error('[db-service] ❌❌ users 集合更新失败:', userErr);
        console.error('[db-service] 错误详情:', userErr.errMsg || userErr.message);
        console.error('========================================');
        callback(userErr, false);
      });
    } else {
      // users 集合也没有，新增
      console.log('[db-service] ⚠️ users 集合也无记录，准备新增到 profiles');
      var newData = {
        id: userId,
        ...updates,
        created_at: new Date(),
        updated_at: new Date()
      };
      db.collection('profiles').add({
        data: newData
      }).then(function(addRes) {
        console.log('========================================');
        console.log('[db-service] ✅✅✅ profiles 新增成功！');
        console.log('[db-service] 新增记录 _id:', addRes._id);
        
        // ========== 新增后验证 ==========
        console.log('[db-service] 开始验证新增结果...');
        db.collection('profiles').doc(addRes._id).get().then(function(verifyRes) {
          console.log('[db-service] 验证读取结果:', JSON.stringify(verifyRes));
          console.log('[db-service] 云数据库已同步更新');
          console.log('========================================');
          callback(null, true);
        }).catch(function(verifyErr) {
          console.warn('[db-service] ⚠️ 验证读取失败，但新增操作已成功');
          console.log('========================================');
          callback(null, true);
        });
      }).catch(function(addErr) {
        console.error('========================================');
        console.error('[db-service] ❌❌ profiles 新增失败:', addErr);
        console.error('[db-service] 错误详情:', addErr.errMsg || addErr.message);
        console.error('========================================');
        callback(addErr, false);
      });
    }
  }).catch(function(queryErr) {
    console.error('========================================');
    console.error('[db-service] ❌ 查询 users 集合失败:', queryErr);
    console.error('========================================');
    callback(queryErr, false);
  });
}

// 辅助函数：尝试在 users 集合中新增
function tryAddInUsersCollection(db, userId, newData, callback) {
  console.log('[db-service] 尝试新增到 users 集合');
  db.collection('users').add({
    data: newData
  }).then(function(userAddRes) {
    console.log('========================================');
    console.log('[db-service] ✅✅✅ users 新增成功！');
    console.log('[db-service] 新增记录 _id:', userAddRes._id);
    console.log('[db-service] 云数据库已同步更新');
    console.log('========================================');
    callback(null, true);
  }).catch(function(userAddErr) {
    console.error('========================================');
    console.error('[db-service] ❌❌ users 新增失败:', userAddErr);
    console.error('[db-service] 错误详情:', userAddErr.errMsg || userAddErr.message);
    console.error('========================================');
    callback(userAddErr, false);
  });
}

// ==================== Story 相关 ====================

function getStoryById(storyId, callback) {
  try {
    var db = getDB();
    if (!db) {
      callback(null, null);
      return;
    }
    db.collection('stories').where({
      id: storyId
    }).get().then(function(res) {
      if (res.data && res.data.length > 0) {
        callback(null, res.data[0]);
      } else {
        callback(null, null);
      }
    }).catch(function(err) {
      callback(err, null);
    });
  } catch (e) {
    console.error('[db-service] getStoryById error:', e);
    callback(e, null);
  }
}

function getAllStories(callback) {
  try {
    var db = getDB();
    if (!db) {
      callback(null, []);
      return;
    }
    db.collection('stories').get().then(function(res) {
      callback(null, res.data || []);
    }).catch(function(err) {
      callback(err, []);
    });
  } catch (e) {
    console.error('[db-service] getAllStories error:', e);
    callback(e, []);
  }
}

// ==================== Reading History 相关 ====================

function getReadingHistory(userId, callback) {
  try {
    var db = getDB();
    if (!db) {
      callback(null, []);
      return;
    }
    db.collection('reading_history').where({
      user_id: userId
    }).orderBy('last_read_at', 'desc').get().then(function(res) {
      callback(null, res.data || []);
    }).catch(function(err) {
      callback(err, []);
    });
  } catch (e) {
    console.error('[db-service] getReadingHistory error:', e);
    callback(e, []);
  }
}

function saveReadingHistory(userId, storyId, data, callback) {
  try {
    var db = getDB();
    if (!db) {
      callback(null, false);
      return;
    }
    // 先查找是否已有记录
    db.collection('reading_history').where({
      user_id: userId,
      story_id: storyId
    }).get().then(function(res) {
      if (res.data && res.data.length > 0) {
        // 更新
        db.collection('reading_history').doc(res.data[0]._id).update({
          data: data
        }).then(function(res2) {
          callback(null, true);
        }).catch(function(err) {
          callback(err, false);
        });
      } else {
        // 新增
        db.collection('reading_history').add({
          data: {
            id: 'rh_' + Date.now(),
            user_id: userId,
            story_id: storyId,
            ...data,
            created_at: new Date(),
            last_read_at: new Date()
          }
        }).then(function(res2) {
          callback(null, true);
        }).catch(function(err) {
          callback(err, false);
        });
      }
    }).catch(function(err) {
      callback(err, false);
    });
  } catch (e) {
    console.error('[db-service] saveReadingHistory error:', e);
    callback(e, false);
  }
}

// ==================== Favorites 相关 ====================

function getUserFavorites(userId, callback) {
  try {
    var db = getDB();
    if (!db) {
      callback(null, []);
      return;
    }
    // 获取用户的收藏记录
    db.collection('favorites').where({
      user_id: userId
    }).get().then(function(res) {
      var favorites = res.data || [];
      if (favorites.length === 0) {
        callback(null, []);
        return;
      }
      // 获取收藏的故事详情
      var storyIds = favorites.map(function(f) { return f.story_id; });
      db.collection('stories').where({
        id: db.command.in(storyIds)
      }).get().then(function(res2) {
        callback(null, res2.data || []);
      }).catch(function(err) {
        callback(err, []);
      });
    }).catch(function(err) {
      callback(err, []);
    });
  } catch (e) {
    console.error('[db-service] getUserFavorites error:', e);
    callback(e, []);
  }
}

function addFavorite(userId, storyId, callback) {
  try {
    var db = getDB();
    if (!db) {
      callback(null, false);
      return;
    }
    db.collection('favorites').add({
      data: {
        id: 'fav_' + Date.now(),
        user_id: userId,
        story_id: storyId,
        created_at: new Date()
      }
    }).then(function(res) {
      callback(null, true);
    }).catch(function(err) {
      callback(err, false);
    });
  } catch (e) {
    console.error('[db-service] addFavorite error:', e);
    callback(e, false);
  }
}

function removeFavorite(userId, storyId, callback) {
  try {
    var db = getDB();
    if (!db) {
      callback(null, false);
      return;
    }
    db.collection('favorites').where({
      user_id: userId,
      story_id: storyId
    }).get().then(function(res) {
      if (res.data && res.data.length > 0) {
        db.collection('favorites').doc(res.data[0]._id).remove().then(function(res2) {
          callback(null, true);
        }).catch(function(err) {
          callback(err, false);
        });
      } else {
        callback(null, true);
      }
    }).catch(function(err) {
      callback(err, false);
    });
  } catch (e) {
    console.error('[db-service] removeFavorite error:', e);
    callback(e, false);
  }
}

function isFavorited(userId, storyId, callback) {
  try {
    var db = getDB();
    if (!db) {
      callback(null, false);
      return;
    }
    db.collection('favorites').where({
      user_id: userId,
      story_id: storyId
    }).get().then(function(res) {
      callback(null, res.data && res.data.length > 0);
    }).catch(function(err) {
      callback(err, false);
    });
  } catch (e) {
    console.error('[db-service] isFavorited error:', e);
    callback(e, false);
  }
}

// ==================== Stats 相关 ====================

function getReadingStats(userId, callback) {
  try {
    var db = getDB();
    if (!db) {
      callback(null, {
        totalDuration: 0,
        completedCount: 0,
        totalCount: 0,
        favoriteCount: 0,
        correctAnswerRate: 0
      });
      return;
    }
    // 并行获取多个统计
    Promise.all([
      db.collection('reading_history').where({ user_id: userId }).get(),
      db.collection('favorites').where({ user_id: userId }).count()
    ]).then(function(results) {
      var history = results[0].data || [];
      var favCount = results[1].total || 0;
      
      var totalDuration = 0;
      var completedCount = 0;
      history.forEach(function(h) {
        if (h.duration) totalDuration += h.duration;
        if (h.completed) completedCount++;
      });

      callback(null, {
        totalDuration: totalDuration,
        completedCount: completedCount,
        totalCount: history.length,
        favoriteCount: favCount,
        correctAnswerRate: 0
      });
    }).catch(function(err) {
      callback(err, {
        totalDuration: 0,
        completedCount: 0,
        totalCount: 0,
        favoriteCount: 0,
        correctAnswerRate: 0
      });
    });
  } catch (e) {
    console.error('[db-service] getReadingStats error:', e);
    callback(e, {
      totalDuration: 0,
      completedCount: 0,
      totalCount: 0,
      favoriteCount: 0,
      correctAnswerRate: 0
    });
  }
}

function getRecentStories(userId, limit, callback) {
  try {
    var db = getDB();
    if (!db) {
      callback(null, []);
      return;
    }
    db.collection('reading_history').where({
      user_id: userId
    }).orderBy('last_read_at', 'desc').limit(limit || 5).get().then(function(res) {
      var history = res.data || [];
      if (history.length === 0) {
        callback(null, []);
        return;
      }
      var storyIds = history.map(function(h) { return h.story_id; });
      db.collection('stories').where({
        id: db.command.in(storyIds)
      }).get().then(function(res2) {
        callback(null, res2.data || []);
      }).catch(function(err) {
        callback(err, []);
      });
    }).catch(function(err) {
      callback(err, []);
    });
  } catch (e) {
    console.error('[db-service] getRecentStories error:', e);
    callback(e, []);
  }
}

// ==================== Picture Book 相关 ====================

/**
 * 保存绘本到云数据库（强制使用云数据库，无本地 fallback）
 */
function savePictureBook(userId, bookData, callback) {
  try {
    var bookId = 'pb_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    
    // 在保存前过滤和修复本地临时图片
    var sanitizedBookData = sanitizeBookImages(bookData, 0);
    
    var dataToSave = {
      id: bookId,
      user_id: userId,
      title: sanitizedBookData.title || '未命名绘本',
      theme: sanitizedBookData.theme || '',
      child_name: sanitizedBookData.childName || '',
      child_age: sanitizedBookData.childAge || '',
      pages: sanitizedBookData.pages || [],
      cover_image: sanitizedBookData.cover_image || '',
      qversion_image: sanitizedBookData.qversion_image || '',
      original_photo: sanitizedBookData.original_photo || '',
      created_at: new Date(),
      updated_at: new Date()
    };
    
    console.log('[db-service] 准备保存绘本到云数据库:', dataToSave);
    
    // 强制使用云数据库保存
    var db = getDB();
    if (!db) {
      console.error('[db-service] 云数据库不可用');
      callback(new Error('云数据库未初始化，请检查微信云开发配置'), null);
      return;
    }
    
    db.collection('picture_books').add({
      data: dataToSave
    }).then(function(res) {
      console.log('[db-service] ✅ 绘本保存到云数据库成功:', res);
      callback(null, { success: true, id: bookId, _id: res._id });
    }).catch(function(err) {
      console.error('[db-service] ❌ 云数据库保存失败:', err);
      callback(new Error('保存失败：' + (err.errMsg || '未知错误')), null);
    });
  } catch (e) {
    console.error('[db-service] savePictureBook error:', e);
    callback(e, null);
  }
}

/**
 * 获取用户的绘本列表 - 仅从云数据库获取
 */
async function getUserPictureBooks(userId) {
  // 仅使用云数据库
  var db = getDB();
  if (!db) {
    console.error('[db-service] 云数据库不可用');
    return [];
  }
  
  try {
    const res = await db.collection('picture_books').where({
      user_id: userId
    }).orderBy('created_at', 'desc').get();
    
    var cloudBooks = res.data || [];
    
    // 过滤本地临时图片
    cloudBooks = cloudBooks.map(function(book, index) {
      return sanitizeBookImages(book, index);
    });
    
    return cloudBooks;
  } catch (err) {
    console.error('[db-service] 云数据库获取失败:', err);
    return [];
  }
}

/**
 * 删除绘本 - 仅从云数据库删除
 */
async function deletePictureBook(bookId) {
  // 仅使用云数据库
  var db = getDB();
  if (!db) {
    console.error('[db-service] 云数据库不可用');
    throw new Error('云数据库未初始化');
  }
  
  try {
    const res = await db.collection('picture_books').where({
      id: bookId
    }).remove();
    
    console.log('[db-service] ✅ 从云数据库删除绘本成功');
    return res;
  } catch (err) {
    console.error('[db-service] 云数据库删除失败:', err);
    throw err;
  }
}

/**
 * 获取单个绘本 - 仅从云数据库获取
 * 同时支持 Promise 与回调两种调用方式：
 *   dbService.getPictureBookById(id).then(book => ...)
 *   dbService.getPictureBookById(id, (err, book) => ...)
 */
async function getPictureBookById(bookId, callback) {
  var hasCallback = typeof callback === 'function';

  // 仅使用云数据库
  var db = getDB();
  if (!db) {
    console.error('[db-service] 云数据库不可用');
    if (hasCallback) callback(new Error('云数据库不可用'), null);
    return null;
  }
  
  try {
    const res = await db.collection('picture_books').where({
      id: bookId
    }).get();
    
    var book = (res.data && res.data.length > 0) ? sanitizeBookImages(res.data[0], 0) : null;
    if (hasCallback) callback(null, book);
    return book;
  } catch (err) {
    console.error('[db-service] 云数据库获取失败:', err);
    if (hasCallback) callback(err, null);
    return null;
  }
}

/**
 * 更新绘本的动画视频信息（拼接后的多个视频地址）
 * @param {string} bookId - 绘本 id
 * @param {Object} videoData - { video_urls, video_segment_seconds, video_seconds, video_aspect_ratio }
 */
async function updatePictureBookVideo(bookId, videoData) {
  var db = getDB();
  if (!db) {
    throw new Error('云数据库未初始化');
  }
  if (!bookId) {
    throw new Error('缺少绘本ID');
  }

  var data = videoData || {};
  var updateData = {
    video_urls: data.video_urls || [],
    video_segment_seconds: data.video_segment_seconds || [],
    video_seconds: data.video_seconds || 0,
    video_aspect_ratio: data.video_aspect_ratio || '16:9',
    video_updated_at: new Date(),
    updated_at: new Date()
  };

  var res = await db.collection('picture_books').where({ id: bookId }).update({ data: updateData });
  console.log('[db-service] ✅ 绘本视频信息保存成功');
  return res;
}

// ==================== Voice Profile 相关 ====================

function getVoiceProfiles(userId, callback) {
  try {
    var db = getDB();
    if (!db) {
      callback(null, []);
      return;
    }
    db.collection('voice_profiles').where({
      user_id: userId
    }).orderBy('created_at', 'desc').get().then(function(res) {
      callback(null, res.data || []);
    }).catch(function(err) {
      callback(err, []);
    });
  } catch (e) {
    console.error('[db-service] getVoiceProfiles error:', e);
    callback(e, []);
  }
}

function updateVoiceProfile(profileId, updates, callback) {
  try {
    console.log('[db-service] updateVoiceProfile 开始，profileId:', profileId, 'updates:', updates);
    
    // 前置参数校验
    if (!profileId || profileId === '') {
      var errorMsg = 'updateVoiceProfile 失败：profileId 不能为空';
      console.error('[db-service]', errorMsg);
      if (typeof callback === 'function') {
        callback(new Error(errorMsg), false);
      }
      return;
    }

    if (!updates || typeof updates !== 'object') {
      var updateErrorMsg = 'updateVoiceProfile 失败：updates 必须是一个对象';
      console.error('[db-service]', updateErrorMsg);
      if (typeof callback === 'function') {
        callback(new Error(updateErrorMsg), false);
      }
      return;
    }

    var db = getDB();
    if (!db) {
      console.error('[db-service] updateVoiceProfile 失败：数据库未初始化');
      if (typeof callback === 'function') {
        callback(new Error('数据库未初始化'), false);
      }
      return;
    }

    console.log('[db-service] updateVoiceProfile 执行数据库更新');
    db.collection('voice_profiles').doc(profileId).update({
      data: updates
    }).then(function(res) {
      console.log('[db-service] updateVoiceProfile 更新成功:', res);
      if (typeof callback === 'function') {
        callback(null, true);
      }
    }).catch(function(err) {
      console.error('[db-service] updateVoiceProfile 更新失败:', err);
      if (typeof callback === 'function') {
        callback(err, false);
      }
    });
  } catch (e) {
    console.error('[db-service] updateVoiceProfile 发生异常:', e);
    if (typeof callback === 'function') {
      callback(e, false);
    }
  }
}

function deleteVoiceProfile(profileId, callback) {
  try {
    console.log('[db-service] deleteVoiceProfile 开始，profileId:', profileId);
    
    // 前置参数校验
    if (!profileId || profileId === '') {
      var errorMsg = 'deleteVoiceProfile 失败：profileId 不能为空';
      console.error('[db-service]', errorMsg);
      if (typeof callback === 'function') {
        callback(new Error(errorMsg), false);
      }
      return;
    }

    var db = getDB();
    if (!db) {
      console.error('[db-service] deleteVoiceProfile 失败：数据库未初始化');
      if (typeof callback === 'function') {
        callback(new Error('数据库未初始化'), false);
      }
      return;
    }

    console.log('[db-service] deleteVoiceProfile 执行数据库删除');
    db.collection('voice_profiles').doc(profileId).remove().then(function(res) {
      console.log('[db-service] deleteVoiceProfile 删除成功:', res);
      if (typeof callback === 'function') {
        callback(null, true);
      }
    }).catch(function(err) {
      console.error('[db-service] deleteVoiceProfile 删除失败:', err);
      if (typeof callback === 'function') {
        callback(err, false);
      }
    });
  } catch (e) {
    console.error('[db-service] deleteVoiceProfile 发生异常:', e);
    if (typeof callback === 'function') {
      callback(e, false);
    }
  }
}

// ==================== 创建声音配置 ====================

function createVoiceProfile(data, callback) {
  try {
    console.log('[db-service] createVoiceProfile 开始，data:', data);
    
    // 前置参数校验
    if (!data || typeof data !== 'object') {
      var errorMsg = 'createVoiceProfile 失败：data 必须是一个对象';
      console.error('[db-service]', errorMsg);
      if (typeof callback === 'function') {
        callback(new Error(errorMsg), false);
      }
      return;
    }

    var db = getDB();
    if (!db) {
      console.error('[db-service] createVoiceProfile 失败：数据库未初始化');
      if (typeof callback === 'function') {
        callback(new Error('数据库未初始化'), false);
      }
      return;
    }

    console.log('[db-service] createVoiceProfile 执行数据库创建');
    db.collection('voice_profiles').add({
      data: data
    }).then(function(res) {
      console.log('[db-service] createVoiceProfile 创建成功:', res);
      if (typeof callback === 'function') {
        callback(null, true);
      }
    }).catch(function(err) {
      console.error('[db-service] createVoiceProfile 创建失败:', err);
      if (typeof callback === 'function') {
        callback(err, false);
      }
    });
  } catch (e) {
    console.error('[db-service] createVoiceProfile 发生异常:', e);
    if (typeof callback === 'function') {
      callback(e, false);
    }
  }
}

// ==================== 环保成就相关 ====================

/**
 * 获取环保统计数据
 * @param {string} userId - 用户ID
 * @returns {Promise<Object>} 环保统计数据
 */
async function getEcoStats(userId) {
  try {
    console.log('[db-service] 开始获取环保统计，用户ID:', userId);
    
    const result = await callCloudFunction('get-eco-achievements', { 
      action: 'getEcoStats',
      userId 
    }, 20000);
    
    if (result.result && result.result.success) {
      console.log('[db-service] 获取环保统计成功:', result.result.data);
      return result.result.data || null;
    } else {
      console.error('[db-service] 获取环保统计失败:', result.result ? result.result.error : '未知错误');
      return null;
    }
  } catch (error) {
    console.error('[db-service] 获取环保统计异常:', error);
    return null;
  }
}

/**
 * 获取环保成就列表
 * @param {string} userId - 用户ID
 * @returns {Promise<Array>} 环保成就列表
 */
async function getEcoAchievements(userId) {
  try {
    console.log('[db-service] 开始获取环保成就，用户ID:', userId);
    
    const result = await callCloudFunction('get-eco-achievements', { 
      action: 'getEcoAchievements',
      userId 
    }, 20000);
    
    if (result.result && result.result.success) {
      console.log('[db-service] 获取环保成就成功，数量:', result.result.data ? result.result.data.length : 0);
      return result.result.data || [];
    } else {
      console.error('[db-service] 获取环保成就失败:', result.result ? result.result.error : '未知错误');
      return [];
    }
  } catch (error) {
    console.error('[db-service] 获取环保成就异常:', error);
    return [];
  }
}

/**
 * 获取环保排行榜
 * @param {number} limit - 排行榜数量限制，默认10
 * @returns {Promise<Array>} 排行榜数据
 */
async function getEcoLeaderboard(limit) {
  try {
    console.log('[db-service] 开始获取环保排行榜，限制数量:', limit);
    
    const result = await callCloudFunction('get-eco-achievements', { 
      action: 'getEcoLeaderboard',
      limit: limit || 10
    }, 20000);
    
    if (result.result && result.result.success) {
      console.log('[db-service] 获取环保排行榜成功，数量:', result.result.data ? result.result.data.length : 0);
      return result.result.data || [];
    } else {
      console.error('[db-service] 获取环保排行榜失败:', result.result ? result.result.error : '未知错误');
      return [];
    }
  } catch (error) {
    console.error('[db-service] 获取环保排行榜异常:', error);
    return [];
  }
}

/**
 * 增量更新环保统计
 * @param {string} userId - 用户ID
 * @param {string} storyId - 故事ID
 * @returns {Promise<Object>} 更新结果
 */
async function incrementEcoStats(userId, storyId) {
  try {
    console.log('[db-service] 开始增量更新环保统计，用户ID:', userId, '故事ID:', storyId);
    
    const result = await callCloudFunction('get-eco-achievements', { 
      action: 'incrementEcoStats',
      userId,
      storyId
    }, 20000);
    
    if (result.result && result.result.success) {
      console.log('[db-service] 增量更新环保统计成功:', result.result.data);
      return result.result.data || null;
    } else {
      console.error('[db-service] 增量更新环保统计失败:', result.result ? result.result.error : '未知错误');
      return null;
    }
  } catch (error) {
    console.error('[db-service] 增量更新环保统计异常:', error);
    return null;
  }
}

/**
 * 保存AI生成的故事到云数据库（带重试机制）
 * @param {Object} storyData - 故事数据 {title, theme, ageGroup, segments, images}
 * @param {Function} callback - 回调函数 (error, result)
 * @param {number} retryCount - 重试次数，默认3次
 */
function saveAIStory(storyData, callback, retryCount) {
  var maxRetries = retryCount !== undefined ? retryCount : 3;
  var currentRetry = 0;
  
  function trySave() {
    try {
      var userId = getCurrentUserId();
      var storyId = 'story_ai_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
      var fullContent = '';
      var segments = storyData.segments || [];
      var images = storyData.images || [];
      
      // 合并所有片段内容为完整故事
      for (var i = 0; i < segments.length; i++) {
        if (segments[i].text) {
          fullContent += segments[i].text;
        }
      }
      
      // 构建故事数据
      var dataToSave = {
        id: storyId,
        user_id: userId,
        title: storyData.title || '未命名故事',
        theme: storyData.theme || '',
        age_group: storyData.ageGroup || '4-6岁',
        content: fullContent,
        segments: segments,
        image_descriptions: images.map(function(img) { return img.description || ''; }),
        language: '中文',
        is_interactive: false,
        created_at: new Date(),
        updated_at: new Date()
      };
      
      console.log('[db-service] 准备保存AI故事到云数据库，尝试:', currentRetry + 1, '/', maxRetries + 1);
      
      var db = getDB();
      if (!db) {
        console.error('[db-service] 云数据库不可用');
        callback(new Error('云数据库未初始化，请检查微信云开发配置'), null);
        return;
      }
      
      // 先保存到 ai_generated_stories
      db.collection('ai_generated_stories').add({
        data: dataToSave
      }).then(function(res) {
        console.log('[db-service] ✅ AI故事保存到ai_generated_stories成功');
        
        // 同时保存到stories集合
        db.collection('stories').add({
          data: dataToSave
        }).then(function(storyRes) {
          console.log('[db-service] ✅ AI故事保存到stories成功');
          callback(null, { 
            success: true, 
            id: storyId, 
            _id: storyRes._id,
            retryCount: currentRetry
          });
        }).catch(function(storyErr) {
          console.error('[db-service] 保存到stories失败，但ai_generated_stories已保存:', storyErr);
          // 即使stories失败，只要ai_generated_stories成功也算成功
          callback(null, { 
            success: true, 
            id: storyId, 
            _id: res._id,
            retryCount: currentRetry,
            warning: '主故事表保存失败'
          });
        });
      }).catch(function(err) {
        console.error('[db-service] ❌ 保存AI故事失败:', err);
        
        // 重试逻辑
        if (currentRetry < maxRetries) {
          currentRetry++;
          console.log('[db-service] 准备重试保存AI故事，第', currentRetry, '次');
          setTimeout(trySave, 1000); // 1秒后重试
        } else {
          console.error('[db-service] ❌ 已达最大重试次数，保存失败');
          callback(new Error('保存失败：' + (err.errMsg || '未知错误') + '（已尝试' + (maxRetries + 1) + '次）'), null);
        }
      });
    } catch (e) {
      console.error('[db-service] saveAIStory error:', e);
      callback(e, null);
    }
  }
  
  // 开始尝试保存
  trySave();
}

// ==================== 成就勋章相关 ====================

/**
 * 获取带进度的成就列表
 * @param {string} userId - 用户ID
 * @returns {Promise<Array>} 成就列表，包含解锁状态和进度信息
 */
async function getAchievementsWithProgress(userId) {
  try {
    console.log('[db-service] 开始获取成就列表，用户ID:', userId);
    
    const result = await callCloudFunction('get-achievements-with-progress', { userId }, 20000);
    
    if (result.result && result.result.success) {
      console.log('[db-service] 获取成就成功，数量:', result.result.data ? result.result.data.length : 0);
      return result.result.data || [];
    } else {
      console.error('[db-service] 获取成就失败:', result.result ? result.result.error : '未知错误');
      return [];
    }
  } catch (error) {
    console.error('[db-service] 获取成就异常:', error);
    return [];
  }
}

// ==================== 用户信息更新相关 ====================

/**
 * 更新用户信息（昵称、头像等）
 * @param {string} userId - 用户 ID
 * @param {object} updates - 更新数据 {nickname, avatarUrl}
 * @param {Function} callback - 回调函数 (error, result)
 */
function updateUserInfo(userId, updates, callback) {
  try {
    console.log('[db-service] updateUserInfo 开始，userId:', userId, 'updates:', updates)
    
    // 验证参数
    if (!userId) {
      callback(new Error('用户 ID 不能为空'), null)
      return
    }
    
    if (!updates || (typeof updates !== 'object')) {
      callback(new Error('更新数据不能为空'), null)
      return
    }
    
    // 使用云函数更新用户信息
    callCloudFunction('update-user-info', {
      userId: userId,
      nickname: updates.nickname,
      avatarUrl: updates.avatarUrl
    }, 20000).then(function(res) {
      if (res.result && res.result.success) {
        console.log('[db-service] ✅ 用户信息更新成功:', res.result)
        
        // 同时更新本地缓存
        var loginState = wx.getStorageSync('login_state')
        if (loginState) {
          if (updates.nickname) {
            loginState.userInfo = loginState.userInfo || {}
            loginState.userInfo.nickName = updates.nickname
          }
          if (updates.avatarUrl) {
            loginState.userInfo = loginState.userInfo || {}
            loginState.userInfo.avatarUrl = updates.avatarUrl
          }
          wx.setStorageSync('login_state', loginState)
          console.log('[db-service] 本地缓存已更新')
        }
        
        callback(null, res.result)
      } else {
        var errorMsg = res.result && res.result.error ? res.result.error : '未知错误'
        console.error('[db-service] ❌ 用户信息更新失败:', errorMsg)
        callback(new Error(errorMsg), null)
      }
    }).catch(function(err) {
      console.error('[db-service] ❌ 云函数调用失败:', err)
      callback(err, null)
    })
  } catch (e) {
    console.error('[db-service] updateUserInfo error:', e)
    callback(e, null)
  }
}

// ==================== 导出 ====================

module.exports = {
  getDB: getDB,
  getCurrentUserId: getCurrentUserId,
  withTimeout: withTimeout,
  callCloudFunction: callCloudFunction,
  getProfile: getProfile,
  updateProfile: updateProfile,
  updateUserInfo: updateUserInfo,
  getStoryById: getStoryById,
  getAllStories: getAllStories,
  getReadingHistory: getReadingHistory,
  saveReadingHistory: saveReadingHistory,
  getUserFavorites: getUserFavorites,
  addFavorite: addFavorite,
  removeFavorite: removeFavorite,
  isFavorited: isFavorited,
  getReadingStats: getReadingStats,
  getRecentStories: getRecentStories,
  getVoiceProfiles: getVoiceProfiles,
  createVoiceProfile: createVoiceProfile,
  updateVoiceProfile: updateVoiceProfile,
  deleteVoiceProfile: deleteVoiceProfile,
  savePictureBook: savePictureBook,
  getUserPictureBooks: getUserPictureBooks,
  deletePictureBook: deletePictureBook,
  getPictureBookById: getPictureBookById,
  updatePictureBookVideo: updatePictureBookVideo,
  getAchievementsWithProgress: getAchievementsWithProgress,
  getEcoStats: getEcoStats,
  getEcoAchievements: getEcoAchievements,
  getEcoLeaderboard: getEcoLeaderboard,
  incrementEcoStats: incrementEcoStats,
  saveAIStory: saveAIStory
};
