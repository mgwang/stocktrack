const db = wx.cloud.database()
const _ = db.command

const COLLECTIONS = {
  ITEMS: 'items',
  ARCHIVES: 'archives',
  SETTINGS: 'settings'
}

let _openid = null

const getOpenid = async () => {
  if (_openid) return _openid
  const res = await wx.cloud.callFunction({ name: 'login' })
  _openid = res.result.openid
  return _openid
}

const resetOpenid = () => { _openid = null }

const itemApi = {
  getAll: async () => {
    // 微信云数据库 .get() 默认只返回 20 条
    // 用 count + skip/limit 循环拉取全部，不加 orderBy 避免 skip 翻页时重复/遗漏
    // 排序在客户端做
    const PAGE = 20
    const countRes = await db.collection(COLLECTIONS.ITEMS)
      .where({ archived: false })
      .count()
    const total = countRes.total
    console.log('[itemApi.getAll] 未归档物品总数:', total)
    let all = []
    for (let offset = 0; offset < total; offset += PAGE) {
      const res = await db.collection(COLLECTIONS.ITEMS)
        .where({ archived: false })
        .skip(offset)
        .limit(PAGE)
        .get()
      all = all.concat(res.data)
    }
    // 客户端按 updateTime 降序
    all.sort((a, b) => {
      const ta = a.updateTime ? new Date(a.updateTime).getTime() : 0
      const tb = b.updateTime ? new Date(b.updateTime).getTime() : 0
      return tb - ta
    })
    console.log('[itemApi.getAll] 实际拉取到:', all.length)
    return all
  },

  getById: async (id) => {
    const res = await db.collection(COLLECTIONS.ITEMS).doc(id).get()
    return res.data
  },

  getExpiring: async (days) => {
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const now = new Date()
    const future = new Date(now.getTime() + days * 24 * 60 * 60 * 1000)

    // expiryDate 以 'YYYY-MM-DD' 字符串存储，须用字符串比较（字典序等价于日期序）
    const res = await db.collection(COLLECTIONS.ITEMS)
      .where({
        archived: false,
        'batches.expiryDate': _.gte(fmt(now)).and(_.lte(fmt(future)))
      })
      .orderBy('updateTime', 'desc')
      .limit(100)
      .get()
    return res.data
  },

  getExpired: async () => {
    const now = new Date()
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

    const res = await db.collection(COLLECTIONS.ITEMS)
      .where({
        archived: false,
        'batches.expiryDate': _.lt(fmt(now))
      })
      .orderBy('updateTime', 'desc')
      .limit(100)
      .get()
    return res.data
  },

  add: async (data) => {
    const res = await db.collection(COLLECTIONS.ITEMS).add({
      data: {
        ...data,
        batches: data.batches || [],
        archived: false,
        createTime: db.serverDate(),
        updateTime: db.serverDate()
      }
    })
    return res._id
  },

  update: async (id, data) => {
    await db.collection(COLLECTIONS.ITEMS).doc(id).update({
      data: {
        ...data,
        updateTime: db.serverDate()
      }
    })
  },



  updateBatchQuantity: async (id, batchIndex, quantity) => {
    const item = await itemApi.getById(id)
    const batches = [...item.batches]
    batches[batchIndex] = { ...batches[batchIndex], quantity }
    
    await db.collection(COLLECTIONS.ITEMS).doc(id).update({
      data: {
        batches,
        updateTime: db.serverDate()
      }
    })
  },

  delete: async (id) => {
    await db.collection(COLLECTIONS.ITEMS).doc(id).remove()
  },

  archive: async (id) => {
    const { _openid, ...itemData } = await itemApi.getById(id)
    await archiveApi.add({
      ...itemData,
      originalId: id,
      archiveTime: db.serverDate()
    })
    await db.collection(COLLECTIONS.ITEMS).doc(id).update({
      data: {
        archived: true,
        updateTime: db.serverDate()
      }
    })
  }
}

const archiveApi = {
  getAll: async () => {
    const PAGE = 20
    const countRes = await db.collection(COLLECTIONS.ARCHIVES).count()
    const total = countRes.total
    let all = []
    for (let offset = 0; offset < total; offset += PAGE) {
      const res = await db.collection(COLLECTIONS.ARCHIVES)
        .skip(offset)
        .limit(PAGE)
        .get()
      all = all.concat(res.data)
    }
    // 客户端按 archiveTime 降序
    all.sort((a, b) => {
      const ta = a.archiveTime ? new Date(a.archiveTime).getTime() : 0
      const tb = b.archiveTime ? new Date(b.archiveTime).getTime() : 0
      return tb - ta
    })
    return all
  },

  getById: async (id) => {
    const res = await db.collection(COLLECTIONS.ARCHIVES).doc(id).get()
    return res.data
  },

  add: async (data) => {
    const res = await db.collection(COLLECTIONS.ARCHIVES).add({
      data: {
        ...data,
        createTime: db.serverDate()
      }
    })
    return res._id
  },

  delete: async (id) => {
    await db.collection(COLLECTIONS.ARCHIVES).doc(id).remove()
  },

  update: async (id, data) => {
    await db.collection(COLLECTIONS.ARCHIVES).doc(id).update({
      data: { ...data, updateTime: db.serverDate() }
    })
  },

  restore: async (id) => {
    const archive = await archiveApi.getById(id)
    const newData = {
      name: archive.name,
      category: archive.category,
      unit: archive.unit,
      price: archive.price,
      location: archive.location,
      owner_name: archive.owner_name || '',
      owner_id: archive.owner_id || '',
      tags: archive.tags,
      remark: archive.remark,
      batches: (archive.batches || []).map(batch => ({
        ...batch,
        purchaseDate: null
      })),
      archived: false
    }
    // make sure no reserved fields like _openid are carried over
    if (newData._openid) delete newData._openid
    await itemApi.add(newData)
    await archiveApi.delete(id)
  },

  // 按 owner_id 批量同步 archives.owner_name（稳定 ID，不会串号）
  countByOwnerId: async (ownerId) => {
    if (!ownerId) return 0
    const res = await db.collection(COLLECTIONS.ARCHIVES)
      .where({ owner_id: ownerId })
      .count()
    return res.total
  },

  updateOwnerNameByOwnerId: async (ownerId, newName) => {
    if (!ownerId) return
    await db.collection(COLLECTIONS.ARCHIVES)
      .where({ owner_id: ownerId })
      .update({
        data: { owner_name: newName, updateTime: db.serverDate() }
      })
  },

  clearOwnerNameByOwnerId: async (ownerId) => {
    if (!ownerId) return
    await db.collection(COLLECTIONS.ARCHIVES)
      .where({ owner_id: ownerId })
      .update({
        data: { owner_name: '', owner_id: '', updateTime: db.serverDate() }
      })
  },

  // 旧版字符串匹配（仅用于数据迁移兜底，新逻辑不再使用）
  countByName: async (name) => {
    const res = await db.collection(COLLECTIONS.ARCHIVES)
      .where({ owner_name: name })
      .count()
    return res.total
  },

  updateOwnerName: async (oldName, newName) => {
    await db.collection(COLLECTIONS.ARCHIVES)
      .where({ owner_name: oldName })
      .update({
        data: { owner_name: newName, updateTime: db.serverDate() }
      })
  },

  clearOwnerName: async (name) => {
    await db.collection(COLLECTIONS.ARCHIVES)
      .where({ owner_name: name })
      .update({
        data: { owner_name: '', updateTime: db.serverDate() }
      })
  }
}

// 剔除文档保留字段，避免把 _id/openid 等回写进数据库
const stripReserved = (data) => {
  const cleaned = { ...data }
  delete cleaned._id
  delete cleaned._openid
  delete cleaned.openid
  delete cleaned.createTime
  delete cleaned.updateTime
  return cleaned
}

const settingsApi = {
  get: async () => {
    const openid = await getOpenid()
    const res = await db.collection(COLLECTIONS.SETTINGS)
      .where({ openid })
      .orderBy('updateTime', 'desc')
      .limit(1).get()
    if (res.data.length > 0) {
      return res.data[0]
    }
    return null
  },

  set: async (data) => {
    const openid = await getOpenid()
    const cleaned = stripReserved(data)
    const existing = await settingsApi.get()
    if (existing) {
      await db.collection(COLLECTIONS.SETTINGS).doc(existing._id).update({
        data: {
          ...cleaned,
          updateTime: db.serverDate()
        }
      })
      return existing._id
    } else {
      const res = await db.collection(COLLECTIONS.SETTINGS).add({
        data: {
          ...cleaned,
          openid,
          createTime: db.serverDate(),
          updateTime: db.serverDate()
        }
      })
      return res._id
    }
  },

  getDefault: () => ({
    autoArchiveExpired: false,
    autoArchiveEmpty: true
  })
}

const userApi = {
  get: async () => {
    const openid = await getOpenid()
    const res = await db.collection('users')
      .where({ openid })
      .orderBy('updateTime', 'desc')
      .limit(1).get()
    return res.data.length > 0 ? res.data[0] : null
  },
  getAll: async () => {
    // 返回全部用户（含 _id、openid、nickName），供表单选择归属人时使用
    const res = await db.collection('users')
      .orderBy('createTime', 'desc')
      .limit(100)
      .get()
    return res.data
  },
  getById: async (id) => {
    const res = await db.collection('users').doc(id).get()
    return res.data
  },
  set: async (data) => {
    const openid = await getOpenid()
    const cleaned = stripReserved(data)
    const existing = await userApi.get()
    if (existing) {
      await db.collection('users').doc(existing._id).update({
        data: { ...cleaned, updateTime: db.serverDate() }
      })
    } else {
      await db.collection('users').add({
        data: { ...cleaned, openid, role: data.role || 'member', createTime: db.serverDate(), updateTime: db.serverDate() }
      })
    }
  },
  getByName: async (name) => {
    const res = await db.collection('users').where({ nickName: name }).limit(1).get()
    return res.data.length > 0 ? res.data[0] : null
  },
  updateById: async (id, data) => {
    await db.collection('users').doc(id).update({
      data: { ...stripReserved(data), updateTime: db.serverDate() }
    })
  },
  removeById: async (id) => {
    await db.collection('users').doc(id).remove()
  },
  addMember: async (name) => {
    await db.collection('users').add({
      data: { nickName: name, avatarUrl: '', role: 'member', createTime: db.serverDate(), updateTime: db.serverDate() }
    })
  }
}

// 归属同步统一入口：改昵称/删成员时按 owner_id 同步 items + archives 的 owner_name
// 之前这段逻辑散落在 settings/members 页面重复实现（且各写各的、口径不一），抽到这里保证一致性
// 规则：登录用户 owner_id = openid；手动添加的成员 owner_id = users._id；只影响未归档物品（archived: false）
const ownerApi = {
  // 统计 owner_id 名下的记录数（未归档物品 + 归档），供确认弹窗/判断是否需同步使用
  count: async (ownerId) => {
    if (!ownerId) return { items: 0, archives: 0 }
    const [itemCount, archiveCount] = await Promise.all([
      memberApi.countByOwnerId(ownerId),
      archiveApi.countByOwnerId(ownerId)
    ])
    return { items: itemCount, archives: archiveCount }
  },

  // 改昵称：把 owner_id 名下未归档物品 + 归档记录的 owner_name 更新为 newName
  // 返回同步的总条数（物品 + 归档合计）
  rename: async (ownerId, newName) => {
    if (!ownerId || !newName) return 0
    const { items: itemCount, archives: archiveCount } = await ownerApi.count(ownerId)
    let synced = 0
    if (itemCount > 0) {
      await memberApi.updateOwnerNameByOwnerId(ownerId, newName)
      synced += itemCount
    }
    if (archiveCount > 0) {
      await archiveApi.updateOwnerNameByOwnerId(ownerId, newName)
      synced += archiveCount
    }
    return synced
  },

  // 删除成员：清空 owner_id 名下 items + archives 的归属信息（owner_name + owner_id），变为无归属状态
  clear: async (ownerId) => {
    if (!ownerId) return
    const { items: itemCount, archives: archiveCount } = await ownerApi.count(ownerId)
    if (itemCount > 0) await memberApi.clearOwnerNameByOwnerId(ownerId)
    if (archiveCount > 0) await archiveApi.clearOwnerNameByOwnerId(ownerId)
  }
}

const memberApi = {
  getAll: async () => {
    const res = await db.collection('members')
      .orderBy('createTime', 'desc')
      .get()
    return res.data
  },

  add: async (name) => {
    const existing = await db.collection('members')
      .where({ name })
      .get()
    if (existing.data.length > 0) {
      throw new Error('成员名称已存在')
    }
    const res = await db.collection('members').add({
      data: {
        name,
        createTime: db.serverDate()
      }
    })
    return res._id
  },

  update: async (id, newName) => {
    const current = await db.collection('members').doc(id).get()
    if (current.data.name !== newName) {
      const existing = await db.collection('members')
        .where({ name: newName })
        .get()
      if (existing.data.length > 0) {
        throw new Error('成员名称已存在')
      }
    }
    await db.collection('members').doc(id).update({
      data: {
        name: newName,
        updateTime: db.serverDate()
      }
    })
  },

  delete: async (id) => {
    await db.collection('members').doc(id).remove()
  },

  // 按 owner_id 批量同步 items.owner_name（稳定 ID，不会串号）
  // 只统计/更新未归档物品（archived: false）；已归档物品在 archives 集合中另行同步
  countByOwnerId: async (ownerId) => {
    if (!ownerId) return 0
    const res = await db.collection(COLLECTIONS.ITEMS)
      .where({ owner_id: ownerId, archived: false })
      .count()
    return res.total
  },

  updateOwnerNameByOwnerId: async (ownerId, newName) => {
    if (!ownerId) return
    await db.collection(COLLECTIONS.ITEMS)
      .where({ owner_id: ownerId, archived: false })
      .update({
        data: { owner_name: newName, updateTime: db.serverDate() }
      })
  },

  clearOwnerNameByOwnerId: async (ownerId) => {
    if (!ownerId) return
    await db.collection(COLLECTIONS.ITEMS)
      .where({ owner_id: ownerId, archived: false })
      .update({
        data: { owner_name: '', owner_id: '', updateTime: db.serverDate() }
      })
  },

  // 旧版字符串匹配（仅用于数据迁移兜底）
  countByName: async (name) => {
    const res = await db.collection(COLLECTIONS.ITEMS)
      .where({ owner_name: name })
      .count()
    return res.total
  },

  updateItemsOwnerName: async (oldName, newName) => {
    await db.collection(COLLECTIONS.ITEMS)
      .where({ owner_name: oldName })
      .update({
        data: { owner_name: newName, updateTime: db.serverDate() }
      })
  },

  clearItemsOwnerName: async (name) => {
    await db.collection(COLLECTIONS.ITEMS)
      .where({ owner_name: name })
      .update({
        data: { owner_name: '', updateTime: db.serverDate() }
      })
  }
}

const autoArchiveCheck = async () => {
  try {
    const settings = await settingsApi.get()
    if (!settings) return

    const items = await itemApi.getAll()
    const now = new Date()

    for (const item of items) {
      const batches = item.batches || []
      if (batches.length === 0) continue

      let shouldArchive = false

      if (settings.autoArchiveExpired) {
        const allExpired = batches.every(batch => {
          if (!batch.expiryDate) return false
          return new Date(batch.expiryDate) < now
        })
        if (allExpired) shouldArchive = true
      }

      if (!shouldArchive && settings.autoArchiveEmpty) {
        const totalQty = batches.reduce((sum, b) => sum + (parseInt(b.quantity) || 0), 0)
        if (totalQty === 0) shouldArchive = true
      }

      if (shouldArchive) {
        try {
          await itemApi.archive(item._id)
        } catch (e) {
          console.error('自动归档失败:', item._id, e)
        }
      }
    }
  } catch (e) {
    console.error('自动归档检查失败', e)
  }
}

const SEED_FLAG_KEY = 'demoArchivesSeeded'

const seedInitialArchives = async () => {
  try {
    // 每台设备只初始化一次；用户清空数据后不再重灌演示数据
    if (wx.getStorageSync(SEED_FLAG_KEY)) return

    const existing = await archiveApi.getAll()
    if (existing.length > 0) {
      wx.setStorageSync(SEED_FLAG_KEY, true)
      return
    }

    const today = new Date()
    const formatDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

    const daysAgo = (n) => {
      const d = new Date(today)
      d.setDate(d.getDate() - n)
      return formatDate(d)
    }

    const seedItems = [
      {
        name: '牛奶',
        category: 'food',
        unit: '盒',
        price: 12,
        location: '冰箱',
        owner_name: '',
        tags: [],
        remark: '',
        batches: [{
          quantity: 0,
          productionDate: daysAgo(10),
          expiryDate: daysAgo(3),
          purchaseDate: daysAgo(10),
          validDays: '7',
          validMonths: null
        }]
      },
      {
        name: '感冒药',
        category: 'medicine',
        unit: '盒',
        price: 25,
        location: '药箱',
        owner_name: '',
        tags: [],
        remark: '',
        batches: [{
          quantity: 0,
          productionDate: daysAgo(600),
          expiryDate: daysAgo(120),
          purchaseDate: daysAgo(600),
          validDays: null,
          validMonths: '24'
        }]
      },
      {
        name: '健身卡',
        category: 'other',
        unit: '张',
        price: 1200,
        location: '',
        owner_name: '',
        tags: ['健身'],
        remark: '',
        batches: [{
          quantity: 0,
          productionDate: daysAgo(120),
          expiryDate: daysAgo(30),
          purchaseDate: daysAgo(120),
          validDays: '90',
          validMonths: null
        }]
      }
    ]

    for (const item of seedItems) {
      await archiveApi.add({
        ...item,
        archiveTime: db.serverDate()
      })
    }
    wx.setStorageSync(SEED_FLAG_KEY, true)
    console.log('初始归档数据已添加')
  } catch (e) {
    console.error('添加初始归档数据失败', e)
  }
}

module.exports = {
  itemApi,
  archiveApi,
  settingsApi,
  userApi,
  memberApi,
  ownerApi,
  COLLECTIONS,
  autoArchiveCheck,
  seedInitialArchives,
  getOpenid,
  resetOpenid
}
