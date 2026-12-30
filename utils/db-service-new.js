function updateProfile(userId, updates, callback) {
  try {
    console.log('========================================');
    console.log('[db-service] updateProfile 开始');
    console.log('[db-service] userId:', userId);
    console.log('[db-service] updates:', JSON.stringify(updates));
    console.log('========================================');
    var db = getDB();
    if (!db) {
      console.error('[db-service] ❌ 云数据库未初始化');
      callback(new Error('云数据库未初始化'), false);
      return;
    }
    
    // 首先查找是否已存在记录
    db.collection('profiles').where({
      id: userId
    }).get().then(function(res) {
      if (res.data && res.data.length > 0) {
        console.log('[db-service] ✅ 在 profiles 集合中找到记录，准备更新');
        console.log('[db-service] 记录 _id:', res.data[0]._id);
        // 记录存在，更新
        db.collection('profiles').doc(res.data[0]._id).update({
          data: {
            ...updates,
            updated_at: new Date()
          }
        }).then(function(updateRes) {
          console.log('[db-service] profiles 更新原始结果:', JSON.stringify(updateRes));
          
          // 检查更新是否成功（stats.updated > 0）
          var updatedCount = 0;
          if (updateRes.stats && typeof updateRes.stats.updated === 'number') {
            updatedCount = updateRes.stats.updated;
          }
          
          console.log('[db-service] 实际更新的记录数:', updatedCount);
          
          if (updatedCount > 0) {
            console.log('========================================');
            console.log('[db-service] ✅✅✅ profile 更新成功！');
            console.log('[db-service] 更新结果:', JSON.stringify(updateRes));
            console.log('[db-service] 云数据库已同步更新');
            console.log('========================================');
            callback(null, true);
          } else {
            console.error('========================================');
            console.error('[db-service] ❌❌ profiles 更新未生效！');
            console.error('[db-service] stats.updated:', updatedCount);
            console.error('[db-service] 可能数据未变化或记录不存在');
            console.error('========================================');
            callback(new Error('更新未生效：没有记录被修改'), false);
          }
        }).catch(function(err) {
          console.error('========================================');
          console.error('[db-service] ❌ 更新 profile 失败:', err);
          console.error('[db-service] 错误信息:', err.errMsg || err.message);
          console.error('[db-service] 尝试回退到 users 集合');
          console.error('========================================');
          // 如果更新失败，尝试 users 集合
          tryUpdateInUsersCollection(db, userId, updates, callback);
        });
      } else {
        // 记录不存在，新增
        console.log('[db-service] ⚠️ profiles 集合中未找到记录，准备新增');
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
          console.log('[db-service] 云数据库已同步更新');
          console.log('========================================');
          callback(null, true);
        }).catch(function(addErr) {
          console.error('========================================');
          console.error('[db-service] ❌❌ profiles 新增失败:', addErr);
          console.error('[db-service] 错误详情:', addErr.errMsg || addErr.message);
          console.error('========================================');
          // 尝试 users 集合
          tryAddInUsersCollection(db, userId, newData, callback);
        });
      }
    }).catch(function(err) {
      console.error('========================================');
      console.error('[db-service] ❌ 查找 profile 失败:', err);
      console.error('[db-service] 错误详情:', err.errMsg || err.message);
      console.error('========================================');
      // profiles 集合不存在，尝试直接新增
      var newData = {
        id: userId,
        ...updates,
        created_at: new Date(),
        updated_at: new Date()
      };
      console.log('[db-service] 尝试直接新增到 users 集合');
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
      db.collection('users').doc(userRes.data[0]._id).update({
        data: { ...updates, updated_at: new Date() }
      }).then(function(userUpdateRes) {
        console.log('[db-service] users 更新原始结果:', JSON.stringify(userUpdateRes));
        
        // 检查更新是否成功（stats.updated > 0）
        var updatedCount = 0;
        if (userUpdateRes.stats && typeof userUpdateRes.stats.updated === 'number') {
          updatedCount = userUpdateRes.stats.updated;
        }
        
        console.log('[db-service] users 实际更新的记录数:', updatedCount);
        
        if (updatedCount > 0) {
          console.log('========================================');
          console.log('[db-service] ✅✅✅ users 集合更新成功！');
          console.log('[db-service] 更新结果:', JSON.stringify(userUpdateRes));
          console.log('[db-service] 云数据库已同步更新');
          console.log('========================================');
          callback(null, true);
        } else {
          console.error('========================================');
          console.error('[db-service] ❌❌ users 更新未生效！');
          console.error('[db-service] stats.updated:', updatedCount);
          console.error('========================================');
          callback(new Error('更新未生效：没有记录被修改'), false);
        }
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
        console.log('[db-service] 云数据库已同步更新');
        console.log('========================================');
        callback(null, true);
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
