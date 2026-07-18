const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

const calculateRemainingPercentage = (productionDate, expiryDate) => {
  if (!productionDate || !expiryDate) return null
  const prod = new Date(productionDate)
  const expiry = new Date(expiryDate)
  const now = new Date()
  
  const totalDays = (expiry - prod) / (1000 * 60 * 60 * 24)
  const remainingDays = (expiry - now) / (1000 * 60 * 60 * 24)
  
  if (totalDays <= 0) return 0
  return Math.round((remainingDays / totalDays) * 100)
}

const getPurchaseTimeDesc = (purchaseDate) => {
  if (!purchaseDate) return ''
  
  const now = new Date()
  const purchase = new Date(purchaseDate)
  const diffDays = Math.floor((now - purchase) / (1000 * 60 * 60 * 24))
  
  if (diffDays === 0) return '今天购买'
  if (diffDays === 1) return '昨天购买'
  if (diffDays < 7) return `${diffDays}天前购买`
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}周前购买`
  if (diffDays < 365) return `${Math.floor(diffDays / 30)}个月前购买`
  return `${Math.floor(diffDays / 365)}年前购买`
}

const getReminderLevel = (percentage) => {
  if (percentage === null || percentage === undefined) return null
  if (percentage <= 5) return 5
  if (percentage <= 10) return 10
  if (percentage <= 25) return 25
  if (percentage <= 50) return 50
  return null
}

exports.main = async (event, context) => {
  try {
    const settings = await db.collection('settings').get()
    const reminderSettings = settings.data.length > 0 ? settings.data[0] : {
      reminderEnabled: true,
      reminderLevel50: true,
      reminderLevel25: true,
      reminderLevel10: true,
      reminderLevel5: true
    }

    if (!reminderSettings.reminderEnabled) {
      return {
        success: true,
        message: '提醒功能已关闭'
      }
    }

    const checkedLevels = []
    if (reminderSettings.reminderLevel50) checkedLevels.push(50)
    if (reminderSettings.reminderLevel25) checkedLevels.push(25)
    if (reminderSettings.reminderLevel10) checkedLevels.push(10)
    if (reminderSettings.reminderLevel5) checkedLevels.push(5)

    if (checkedLevels.length === 0) {
      return {
        success: true,
        message: '未设置任何提醒级别'
      }
    }

    // Load items in pages to avoid fetching too many at once
    const items = []
    const pageSize = 50
    let offset = 0
    while (true) {
      const res = await db.collection('items')
        .where({ archived: false })
        .skip(offset)
        .limit(pageSize)
        .get()
      if (!res.data || res.data.length === 0) break
      items.push(...res.data)
      if (res.data.length < pageSize) break
      offset += res.data.length
    }

    console.log('checkReminders: loaded items count', items.length)

    // Load existing reminders in chunks (in query limits) to avoid very large IN lists
    const existingReminders = []
    const ids = items.map(item => item._id)
    const inChunk = 50
    for (let i = 0; i < ids.length; i += inChunk) {
      const chunk = ids.slice(i, i + inChunk)
      if (chunk.length === 0) continue
      const res = await db.collection('reminders').where({ itemId: _.in(chunk) }).get()
      if (res && res.data) existingReminders.push(...res.data)
    }

    console.log('checkReminders: loaded existing reminders', existingReminders.length)

    const existingKeyMap = new Set()
    existingReminders.forEach(r => {
      existingKeyMap.add(`${r.itemId}_${r.batchIndex}_${r.level}`)
    })

    const remindersToAdd = []

    for (const item of items) {
      const batches = item.batches || []
      
      batches.forEach((batch, batchIndex) => {
        if (!batch.productionDate || !batch.expiryDate) return

        const remainingPercentage = calculateRemainingPercentage(batch.productionDate, batch.expiryDate)
        
        if (remainingPercentage === null || remainingPercentage < 0) return
        
        const currentLevel = getReminderLevel(remainingPercentage)
        
        if (!currentLevel || !checkedLevels.includes(currentLevel)) return

        const key = `${item._id}_${batchIndex}_${currentLevel}`
        if (existingKeyMap.has(key)) return

        const batchDesc = getPurchaseTimeDesc(batch.purchaseDate)
        const message = batchDesc 
          ? `「${item.name}」(${batchDesc})有效期剩余${currentLevel}%，数量${batch.quantity || 1}${item.unit || ''}`
          : `「${item.name}」有效期剩余${currentLevel}%，数量${batch.quantity || 1}${item.unit || ''}`

        remindersToAdd.push({
          itemId: item._id,
          itemName: item.name,
          category: item.category,
          batchIndex,
          level: currentLevel,
          remainingPercentage,
          expiryDate: batch.expiryDate,
          message,
          read: false,
          createTime: db.serverDate()
        })
      })
    }

    // Insert reminders in controlled concurrency to avoid overwhelming the DB and timeouts
    console.log('checkReminders: remindersToAdd count', remindersToAdd.length)
    for (let i = 0; i < remindersToAdd.length; i += 50) {
      const batch = remindersToAdd.slice(i, i + 50)
      // within each batch, add in very small concurrent groups
      for (let j = 0; j < batch.length; j += 2) {
        const sub = batch.slice(j, j + 2)
        await Promise.all(sub.map(r => db.collection('reminders').add({ data: r })))
      }
      console.log(`checkReminders: inserted batch ${i}/${remindersToAdd.length}`)
    }

    // Auto-archive expired items if enabled
    if (reminderSettings.autoArchiveExpired || reminderSettings.autoArchiveEmpty) {
      const archivePageSize = 50
      let archiveOffset = 0
      const allItems = []
      while (true) {
        const res = await db.collection('items')
          .where({ archived: false })
          .skip(archiveOffset)
          .limit(archivePageSize)
          .get()
        if (!res.data || res.data.length === 0) break
        allItems.push(...res.data)
        if (res.data.length < archivePageSize) break
        archiveOffset += res.data.length
      }

      const archivedIds = []

      for (const item of allItems) {
        const batches = item.batches || []
        const now = new Date()

        // Check if all batches are expired
        if (reminderSettings.autoArchiveExpired) {
          const allExpired = batches.length > 0 && batches.every(batch => {
            if (!batch.expiryDate) return false
            return new Date(batch.expiryDate) < now
          })
          if (allExpired && batches.length > 0) {
            archivedIds.push(item._id)
            continue
          }
        }

        // Check if total quantity is 0
        if (reminderSettings.autoArchiveEmpty) {
          const totalQty = batches.reduce((sum, b) => sum + (b.quantity || 0), 0)
          if (totalQty === 0 && batches.length > 0) {
            archivedIds.push(item._id)
          }
        }
      }

      // Archive items in batches
      for (let i = 0; i < archivedIds.length; i += 50) {
        const chunk = archivedIds.slice(i, i + 50)
        for (const id of chunk) {
          const item = allItems.find(it => it._id === id)
          if (item) {
            await db.collection('archives').add({
              data: {
                ...item,
                originalId: id,
                archiveTime: db.serverDate(),
                createTime: db.serverDate()
              }
            })
            await db.collection('items').doc(id).update({
              data: { archived: true, updateTime: db.serverDate() }
            })
          }
        }
      }

      console.log(`checkReminders: auto-archived ${archivedIds.length} items`)
    }

    return {
      success: true,
      message: `提醒检查完成，新增 ${remindersToAdd.length} 条提醒`,
      count: remindersToAdd.length
    }
  } catch (e) {
    console.error('检查提醒失败', e)
    return {
      success: false,
      message: '检查失败',
      error: e.message
    }
  }
}