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
    const res = await db.collection(COLLECTIONS.ITEMS)
      .where({ archived: false })
      .orderBy('updateTime', 'desc')
      .get()
    return res.data
  },

  getById: async (id) => {
    const res = await db.collection(COLLECTIONS.ITEMS).doc(id).get()
    return res.data
  },

  getExpiring: async (days) => {
    const now = new Date()
    const future = new Date(now.getTime() + days * 24 * 60 * 60 * 1000)
    
    const res = await db.collection(COLLECTIONS.ITEMS)
      .where({
        archived: false,
        'batches.expiryDate': _.gte(now).and(_.lte(future))
      })
      .orderBy('updateTime', 'desc')
      .get()
    return res.data
  },

  getExpired: async () => {
    const now = new Date()
    const res = await db.collection(COLLECTIONS.ITEMS)
      .where({
        archived: false,
        'batches.expiryDate': _.lt(now)
      })
      .orderBy('updateTime', 'desc')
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
    const res = await db.collection(COLLECTIONS.ARCHIVES)
      .orderBy('archiveTime', 'desc')
      .get()
    return res.data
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
      owner_name: archive.user,
      tags: archive.tags,
      remark: archive.remark,
      batches: (archive.batches || []).map(batch => ({
        ...batch,
        purchaseDate: null
      })),
      archived: false
    }
    await itemApi.add(newData)
    await archiveApi.delete(id)
  }
}

const settingsApi = {
  get: async () => {
    const res = await db.collection(COLLECTIONS.SETTINGS).limit(1).get()
    if (res.data.length > 0) {
      return res.data[0]
    }
    return null
  },

  set: async (data) => {
    const openid = await getOpenid()
    const existing = await settingsApi.get()
    if (existing) {
      await db.collection(COLLECTIONS.SETTINGS).doc(existing._id).update({
        data: {
          ...data,
          updateTime: db.serverDate()
        }
      })
      return existing._id
    } else {
      const res = await db.collection(COLLECTIONS.SETTINGS).add({
        data: {
          ...data,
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
    const res = await db.collection('users').limit(1).get()
    return res.data.length > 0 ? res.data[0] : null
  },
  set: async (data) => {
    const existing = await userApi.get()
    if (existing) {
      await db.collection('users').doc(existing._id).update({
        data: { ...data, updateTime: db.serverDate() }
      })
    } else {
      await db.collection('users').add({
        data: { ...data, role: data.role || 'member', createTime: db.serverDate(), updateTime: db.serverDate() }
      })
    }
  },
  getByName: async (name) => {
    const res = await db.collection('users').where({ nickName: name }).limit(1).get()
    return res.data.length > 0 ? res.data[0] : null
  },
  addMember: async (name) => {
    await db.collection('users').add({
      data: { nickName: name, avatarUrl: '', role: 'member', createTime: db.serverDate(), updateTime: db.serverDate() }
    })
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

const seedInitialArchives = async () => {
  try {
    const existing = await archiveApi.getAll()
    if (existing.length > 0) return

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
  COLLECTIONS,
  autoArchiveCheck,
  seedInitialArchives,
  getOpenid,
  resetOpenid
}
