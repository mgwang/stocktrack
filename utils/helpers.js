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
  return Math.round((remainingDays / totalDays) * 100)
}

const calculateTotalQuantity = (batches) => {
  if (!batches || !Array.isArray(batches)) return 0
  return batches.reduce((sum, batch) => sum + (batch.quantity || 0), 0)
}

const calculateTotalValue = (price, batches) => {
  if (!price) return null
  const totalQty = calculateTotalQuantity(batches)
  return parseFloat((price * totalQty).toFixed(2))
}

const getBatchExpiryStatus = (batch) => {
  if (!batch.expiryDate) {
    return { status: 'unknown', label: '未知', shortLabel: '未知', color: '#999', days: null, percentage: null }
  }
  
  const days = calculateRemainingDays(batch.expiryDate)
  const percentage = batch.productionDate 
    ? calculateRemainingPercentage(batch.productionDate, batch.expiryDate)
    : null
  
  if (days < 0) {
    const absDays = Math.abs(days)
    let label = absDays === 1 ? '已过期1天' : `已过期${absDays}天`
    return { status: 'expired', label, shortLabel: label, color: '#f44336', days, percentage }
  }
  if (days === 0) return { status: 'today', label: '今天到期', shortLabel: '今天', color: '#f44336', days: 0, percentage }
  if (days <= 3) return { status: 'urgent', label: `${days}天后到期`, shortLabel: `${days}天`, color: '#F44336', days, percentage }
  if (days <= 7) return { status: 'warning', label: `${days}天后到期`, shortLabel: `${days}天`, color: '#FF9800', days, percentage }
  return { status: 'normal', label: `${days}天后到期`, shortLabel: `${days}天`, color: '#4CAF50', days, percentage }
}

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

const getItemExpiryStatus = (batches) => {
  const earliest = getEarliestExpiryBatch(batches)
  if (!earliest) {
    return { status: 'unknown', label: '未知', color: '#999', days: null }
  }
  return getBatchExpiryStatus(earliest)
}

const { getCategoryById } = require('./categories')

const getCategoryInfo = (categoryId) => {
  return getCategoryById(categoryId)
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

const compareDates = (date1, date2) => {
  const d1 = new Date(date1).getTime()
  const d2 = new Date(date2).getTime()
  if (d1 < d2) return -1
  if (d1 > d2) return 1
  return 0
}

const sortItems = (items) => {
  const sorted = [...items]
  sorted.sort((a, b) => {
    const aEarliest = getEarliestExpiryBatch(a.batches)
    const bEarliest = getEarliestExpiryBatch(b.batches)
    return compareDates(aEarliest?.expiryDate, bEarliest?.expiryDate)
  })
  return sorted
}

module.exports = {
  formatDate,
  formatDateTime,
  calculateRemainingDays,
  calculateRemainingPercentage,
  getCategoryInfo,
  calculateTotalQuantity,
  calculateTotalValue,
  getBatchExpiryStatus,
  getEarliestExpiryBatch,
  getItemExpiryStatus,
  showToast,
  showModal,
  compareDates,
  sortItems
}
