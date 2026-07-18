const db = wx.cloud.database()
const _ = db.command

const COLLECTIONS = {
  SPACES: 'spaces',
  ITEMS: 'items',
  ARCHIVES: 'archives',
  SETTINGS: 'settings',
  REMINDERS: 'reminders'
}

const spaceApi = {
  getAll: async () => {
    const res = await db.collection(COLLECTIONS.SPACES).orderBy('createTime', 'desc').get()
    return res.data
  },

  getById: async (id) => {
    const res = await db.collection(COLLECTIONS.SPACES).doc(id).get()
    return res.data
  },

  getChildren: async (parentId) => {
    const res = await db.collection(COLLECTIONS.SPACES)
      .where({ parentId: parentId || '' })
      .orderBy('createTime', 'desc')
      .get()
    return res.data
  },

  add: async (data) => {
    const res = await db.collection(COLLECTIONS.SPACES).add({
      data: {
        ...data,
        createTime: db.serverDate(),
        updateTime: db.serverDate()
      }
    })
    return res._id
  },

  update: async (id, data) => {
    await db.collection(COLLECTIONS.SPACES).doc(id).update({
      data: {
        ...data,
        updateTime: db.serverDate()
      }
    })
  },

  delete: async (id) => {
    await db.collection(COLLECTIONS.SPACES).doc(id).remove()
  },

  deleteWithChildren: async (id) => {
    const children = await spaceApi.getChildren(id)
    for (const child of children) {
      await spaceApi.deleteWithChildren(child._id)
    }
    await spaceApi.delete(id)
  }
}

const itemApi = {
  getAll: async (spaceId = null) => {
    const where = { archived: false }
    if (spaceId) {
      where.spaceId = spaceId
    }
    const res = await db.collection(COLLECTIONS.ITEMS)
      .where(where)
      .orderBy('updateTime', 'desc')
      .get()
    return res.data
  },

  getById: async (id) => {
    const res = await db.collection(COLLECTIONS.ITEMS).doc(id).get()
    return res.data
  },

  getBySpace: async (spaceId) => {
    const res = await db.collection(COLLECTIONS.ITEMS)
      .where({
        spaceId,
        archived: false
      })
      .orderBy('updateTime', 'desc')
      .get()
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

  search: async (keyword, spaceId = null) => {
    let query = db.collection(COLLECTIONS.ITEMS).where({
      archived: false,
      name: db.RegExp({ regexp: keyword, options: 'i' })
    })
    
    if (spaceId) {
      query = query.where({ spaceId })
    }
    
    const res = await query.orderBy('updateTime', 'desc').get()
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

  addBatch: async (id, batch) => {
    await db.collection(COLLECTIONS.ITEMS).doc(id).update({
      data: {
        batches: _.push(batch),
        updateTime: db.serverDate()
      }
    })
  },

  updateBatch: async (id, batchIndex, batchData) => {
    const item = await itemApi.getById(id)
    const batches = [...item.batches]
    batches[batchIndex] = { ...batches[batchIndex], ...batchData }
    
    await db.collection(COLLECTIONS.ITEMS).doc(id).update({
      data: {
        batches,
        updateTime: db.serverDate()
      }
    })
  },

  removeBatch: async (id, batchIndex) => {
    const item = await itemApi.getById(id)
    const batches = item.batches.filter((_, index) => index !== batchIndex)
    
    await db.collection(COLLECTIONS.ITEMS).doc(id).update({
      data: {
        batches,
        updateTime: db.serverDate()
      }
    })
  },

  updateQuantity: async (id, quantity) => {
    await db.collection(COLLECTIONS.ITEMS).doc(id).update({
      data: {
        quantity,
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
    const item = await itemApi.getById(id)
    await archiveApi.add({
      ...item,
      originalId: id,
      archiveTime: db.serverDate()
    })
    await db.collection(COLLECTIONS.ITEMS).doc(id).update({
      data: {
        archived: true,
        updateTime: db.serverDate()
      }
    })
  },

  batchArchive: async (ids) => {
    for (const id of ids) {
      await itemApi.archive(id)
    }
  }
}

const archiveApi = {
  getAll: async () => {
    const res = await db.collection(COLLECTIONS.ARCHIVES).orderBy('archiveTime', 'desc').get()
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

  restore: async (id) => {
    const archive = await archiveApi.getById(id)
    const newData = {
      name: archive.name,
      category: archive.category,
      unit: archive.unit,
      price: archive.price,
      location: archive.location,
      user: archive.user,
      tags: archive.tags,
      customFields: archive.customFields,
      remark: archive.remark,
      batches: (archive.batches || []).map(batch => ({
        ...batch,
        purchaseDate: null
      })),
      spaceId: archive.spaceId,
      archived: false
    }
    await itemApi.add(newData)
    await archiveApi.delete(id)
  },

  batchRestore: async (ids) => {
    for (const id of ids) {
      await archiveApi.restore(id)
    }
  },

  batchDelete: async (ids) => {
    for (const id of ids) {
      await archiveApi.delete(id)
    }
  }
}

const settingsApi = {
  get: async () => {
    const res = await db.collection(COLLECTIONS.SETTINGS).get()
    if (res.data.length > 0) {
      return res.data[0]
    }
    return null
  },

  set: async (data) => {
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
    reminderEnabled: true,
    reminderLevel50: true,
    reminderLevel25: true,
    reminderLevel10: true,
    reminderLevel5: true,
    reminderFrequency: 'daily',
    reminderTime: '09:00',
    autoArchiveExpired: true,
    autoArchiveEmpty: true,
    customField1: '',
    customField2: '',
    customField3: ''
  })
}

const reminderApi = {
  getAll: async () => {
    const res = await db.collection(COLLECTIONS.REMINDERS).orderBy('createTime', 'desc').get()
    return res.data
  },

  getUnread: async () => {
    const res = await db.collection(COLLECTIONS.REMINDERS)
      .where({ read: false })
      .orderBy('createTime', 'desc')
      .get()
    return res.data
  },

  add: async (data) => {
    const res = await db.collection(COLLECTIONS.REMINDERS).add({
      data: {
        ...data,
        read: false,
        createTime: db.serverDate()
      }
    })
    return res._id
  },

  markAsRead: async (id) => {
    await db.collection(COLLECTIONS.REMINDERS).doc(id).update({
      data: { read: true }
    })
  },

  markAllAsRead: async () => {
    const reminders = await reminderApi.getUnread()
    for (const reminder of reminders) {
      await reminderApi.markAsRead(reminder._id)
    }
  },

  delete: async (id) => {
    await db.collection(COLLECTIONS.REMINDERS).doc(id).remove()
  }
}

module.exports = {
  spaceApi,
  itemApi,
  archiveApi,
  settingsApi,
  reminderApi,
  COLLECTIONS
}