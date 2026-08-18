const formatDate = (date) => {
  if (!date) return ''
  const d = new Date(date)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const formatDateTime = (date) => {
  if (!date) return ''
  const d = new Date(date)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hours = String(d.getHours()).padStart(2, '0')
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day} ${hours}:${minutes}`
}

const calculateRemainingDays = (expiryDate) => {
  if (!expiryDate) return null
  const now = new Date()
  const expiry = new Date(expiryDate)
  const diffTime = expiry - now
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24))
}

const calculateRemainingPercentage = (productionDate, expiryDate) => {
  if (!productionDate || !expiryDate) return null
  const prod = new Date(productionDate)
  const expiry = new Date(expiryDate)
  const now = new Date()
  
  const totalDays = (expiry - prod) / (1000 * 60 * 60 * 24)
  const remainingDays = (expiry - now) / (1000 * 60 * 60 * 24)
  
  if (totalDays <= 0) return 0
  // 返回实际百分比，允许负数表示已过期
  return Math.round((remainingDays / totalDays) * 100)
}

const getReminderLevel = (percentage) => {
  if (percentage === null || percentage === undefined) return null
  if (percentage <= 5) return 5
  if (percentage <= 10) return 10
  if (percentage <= 25) return 25
  if (percentage <= 50) return 50
  return null
}

// 检查是否已过期
const isExpired = (percentage) => {
  return percentage !== null && percentage < 0
}

// 计算物品总数量（从批次汇总）
const calculateTotalQuantity = (batches) => {
  if (!batches || !Array.isArray(batches)) return 0
  return batches.reduce((sum, batch) => sum + (batch.quantity || 0), 0)
}

// 计算物品总价值（单价 × 总数量）
const calculateTotalValue = (price, batches) => {
  if (!price) return null
  const totalQty = calculateTotalQuantity(batches)
  return parseFloat((price * totalQty).toFixed(2))
}

// 获取批次的到期状态
const getBatchExpiryStatus = (batch) => {
  if (!batch.expiryDate) {
    return { status: 'unknown', label: '未知', color: '#999', days: null, percentage: null }
  }
  
  const days = calculateRemainingDays(batch.expiryDate)
  const percentage = batch.productionDate 
    ? calculateRemainingPercentage(batch.productionDate, batch.expiryDate)
    : null
  
  if (days < 0) {
    const absDays = Math.abs(days)
    let label = absDays === 1 ? '已过期1天' : `已过期${absDays}天`
    return { status: 'expired', label, color: '#f44336', days, percentage }
  }
  if (days === 0) return { status: 'today', label: '今天到期', color: '#f44336', days: 0, percentage }
  if (days <= 3) return { status: 'urgent', label: `${days}天后到期`, color: '#F44336', days, percentage }
  if (days <= 7) return { status: 'warning', label: `${days}天后到期`, color: '#FF9800', days, percentage }
  return { status: 'normal', label: `${days}天后到期`, color: '#4CAF50', days, percentage }
}

// 获取物品中最早到期的批次信息（用于列表展示）
const getEarliestExpiryBatch = (batches) => {
  if (!batches || !Array.isArray(batches) || batches.length === 0) return null
  
  let earliest = batches[0]
  for (let i = 1; i < batches.length; i++) {
    const current = batches[i]
    if (!earliest.expiryDate) {
      earliest = current
    } else if (current.expiryDate && new Date(current.expiryDate) < new Date(earliest.expiryDate)) {
      earliest = current
    }
  }
  
  return earliest
}

// 获取物品的整体到期状态（基于最早到期批次）
const getItemExpiryStatus = (batches) => {
  const earliest = getEarliestExpiryBatch(batches)
  if (!earliest) {
    return { status: 'unknown', label: '未知', color: '#999', days: null }
  }
  return getBatchExpiryStatus(earliest)
}

// 分析物品的批次到期统计
const analyzeBatchStats = (batches) => {
  if (!batches || !Array.isArray(batches)) {
    return { total: 0, expiring: 0, expired: 0, normal: 0 }
  }
  
  const stats = { total: 0, expiring: 0, expired: 0, normal: 0 }
  
  batches.forEach(batch => {
    const qty = batch.quantity || 0
    stats.total += qty
    
    const status = getBatchExpiryStatus(batch)
    if (status.status === 'expired') {
      stats.expired += qty
    } else if (status.status === 'urgent' || status.status === 'warning' || status.status === 'today') {
      stats.expiring += qty
    } else {
      stats.normal += qty
    }
  })
  
  return stats
}

// 获取物品中需要提醒的批次列表
const getReminderBatches = (item) => {
  if (!item.batches || !Array.isArray(item.batches)) return []
  
  const reminders = []
  
  item.batches.forEach((batch, index) => {
    const percentage = batch.productionDate 
      ? calculateRemainingPercentage(batch.productionDate, batch.expiryDate)
      : null
    
    if (percentage === null || percentage < 0) return
    
    const level = getReminderLevel(percentage)
    if (level) {
      reminders.push({
        ...batch,
        batchIndex: index,
        remainingPercentage: percentage,
        reminderLevel: level,
        reminderInfo: getReminderLevelInfo(level)
      })
    }
  })
  
  return reminders
}

// 获取批次的购买时间描述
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

const getReminderLevelInfo = (level) => {
  const levels = [
    { level: 50, label: '剩余50%', color: '#FFC107', bgColor: '#fff3e0' },
    { level: 25, label: '剩余25%', color: '#FF9800', bgColor: '#ffe0b2' },
    { level: 10, label: '剩余10%', color: '#F44336', bgColor: '#ffebee' },
    { level: 5, label: '剩余5%', color: '#9C27B0', bgColor: '#f3e5f5' }
  ]
  return levels.find(l => l.level === level) || null
}

const getExpiryStatus = (expiryDate) => {
  const days = calculateRemainingDays(expiryDate)
  if (days === null) return { status: 'unknown', label: '未知', color: '#999', percentage: null }
  if (days < 0) {
    const absDays = Math.abs(days)
    let label = absDays === 1 ? '已过期1天' : `已过期${absDays}天`
    return { status: 'expired', label, color: '#f44336', percentage: days }
  }
  if (days === 0) return { status: 'today', label: '今天到期', color: '#f44336', percentage: 0 }
  if (days <= 3) return { status: 'urgent', label: `${days}天后到期`, color: '#F44336', percentage: days }
  if (days <= 7) return { status: 'warning', label: `${days}天后到期`, color: '#FF9800', percentage: days }
  return { status: 'normal', label: `${days}天后到期`, color: '#4CAF50', percentage: days }
}

const getCategoryInfo = (categoryId) => {
  const categories = [
    { id: 'food', name: '食品', icon: '🍎', color: '#FF5722' },
    { id: 'cosmetic', name: '化妆品', icon: '💄', color: '#E91E63' },
    { id: 'medicine', name: '药品', icon: '💊', color: '#2196F3' },
    { id: 'daily', name: '日用品', icon: '🧴', color: '#00BCD4' },
    { id: 'storedcard', name: '储值卡', icon: '💳', color: '#FF9800' },
    { id: 'other', name: '其他', icon: '📦', color: '#9E9E9E' }
  ]
  return categories.find(c => c.id === categoryId) || categories.find(c => c.id === 'other')
}

const generateId = () => {
  return Date.now().toString(36) + Math.random().toString(36).substr(2)
}

const debounce = (func, wait) => {
  let timeout
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout)
      func(...args)
    }
    clearTimeout(timeout)
    timeout = setTimeout(later, wait)
  }
}

const throttle = (func, limit) => {
  let inThrottle
  return function executedFunction(...args) {
    if (!inThrottle) {
      func(...args)
      inThrottle = true
      setTimeout(() => (inThrottle = false), limit)
    }
  }
}

const showToast = (title, icon = 'none') => {
  wx.showToast({ title, icon, duration: 2000 })
}

const showModal = (title, content, confirmText = '确定', cancelText = '取消') => {
  return new Promise((resolve) => {
    wx.showModal({
      title,
      content,
      confirmText,
      cancelText,
      success: (res) => {
        resolve(res.confirm)
      }
    })
  })
}

const getStorage = (key, defaultValue = null) => {
  try {
    const value = wx.getStorageSync(key)
    return value !== '' ? value : defaultValue
  } catch (e) {
    return defaultValue
  }
}

const setStorage = (key, value) => {
  try {
    wx.setStorageSync(key, value)
    return true
  } catch (e) {
    return false
  }
}

const removeStorage = (key) => {
  try {
    wx.removeStorageSync(key)
    return true
  } catch (e) {
    return false
  }
}

const compareDates = (date1, date2) => {
  const d1 = new Date(date1).getTime()
  const d2 = new Date(date2).getTime()
  if (d1 < d2) return -1
  if (d1 > d2) return 1
  return 0
}

const sortItems = (items, sortBy = 'expiry', order = 'asc') => {
  const sorted = [...items]
  sorted.sort((a, b) => {
    let result = 0
    
    const aTotalQty = calculateTotalQuantity(a.batches)
    const bTotalQty = calculateTotalQuantity(b.batches)
    
    const aEarliest = getEarliestExpiryBatch(a.batches)
    const bEarliest = getEarliestExpiryBatch(b.batches)
    
    switch (sortBy) {
      case 'expiry':
        result = compareDates(aEarliest?.expiryDate, bEarliest?.expiryDate)
        break
      case 'production':
        result = compareDates(aEarliest?.productionDate, bEarliest?.productionDate)
        break
      case 'purchase':
        result = compareDates(aEarliest?.purchaseDate, bEarliest?.purchaseDate)
        break
      case 'quantity':
        result = aTotalQty - bTotalQty
        break
      case 'name':
        result = (a.name || '').localeCompare(b.name || '')
        break
      default:
        result = compareDates(a.createTime, b.createTime)
    }
    return order === 'desc' ? -result : result
  })
  return sorted
}

module.exports = {
  formatDate,
  formatDateTime,
  calculateRemainingDays,
  calculateRemainingPercentage,
  getReminderLevel,
  getReminderLevelInfo,
  getExpiryStatus,
  getCategoryInfo,
  isExpired,
  calculateTotalQuantity,
  calculateTotalValue,
  getBatchExpiryStatus,
  getEarliestExpiryBatch,
  getItemExpiryStatus,
  analyzeBatchStats,
  getReminderBatches,
  getPurchaseTimeDesc,
  generateId,
  debounce,
  throttle,
  showToast,
  showModal,
  getStorage,
  setStorage,
  removeStorage,
  compareDates,
  sortItems
}