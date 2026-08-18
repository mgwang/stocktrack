const { showToast } = require('./helpers')
const { CATEGORIES } = require('./categories')

const getTodayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const createEmptyForm = () => {
  return {
    name: '',
    category: '',
    unit: '',
    price: '',
    location: '',
    user: '',
    ownerId: '',
    tagsStr: '',
    remark: '',
    batches: [{
      quantity: '1',
      productionDate: getTodayStr(),
      expiryDate: '',
      purchaseDate: getTodayStr(),
      validDays: '',
      validMonths: ''
    }]
  }
}

const itemToForm = (item) => {
  return {
    name: item.name || '',
    category: item.category || '',
    unit: item.unit || '',
    price: item.price || '',
    location: item.location || '',
    user: item.owner_name || '',
    ownerId: item.owner_id || '',
    tagsStr: item.tags ? item.tags.join(', ') : '',
    remark: item.remark || '',
    batches: (item.batches || []).map(batch => ({
      quantity: batch.quantity || '',
      productionDate: batch.productionDate || '',
      expiryDate: batch.expiryDate || '',
      purchaseDate: batch.purchaseDate || '',
      validDays: batch.validDays || '',
      validMonths: batch.validMonths || ''
    }))
  }
}

const formToItem = (form) => {
  const tags = form.tagsStr 
    ? form.tagsStr.split(/[,，]/).map(t => t.trim()).filter(t => t) 
    : []

  const batches = form.batches.map(batch => {
    const quantity = parseInt(batch.quantity) || 0
    return {
      quantity,
      productionDate: batch.productionDate || null,
      expiryDate: batch.expiryDate || null,
      purchaseDate: batch.purchaseDate || null,
      validDays: batch.validDays || null,
      validMonths: batch.validMonths || null
    }
  }).filter(batch => batch.quantity > 0)

  return {
    name: form.name.trim(),
    category: form.category || '',
    unit: form.unit || '',
    price: form.price ? parseFloat(form.price) : null,
    location: form.location || '',
    owner_name: form.user || '',
    owner_id: form.ownerId || '',
    tags,
    remark: form.remark || '',
    batches
  }
}

const validateForm = (form) => {
  if (!form.name || !form.name.trim()) {
    showToast('请输入物品名称')
    return false
  }
  
  if (!form.batches || form.batches.length === 0) {
    showToast('请至少添加一个有效批次')
    return false
  }
  
  const validBatches = form.batches.filter(batch => {
    const qty = parseFloat(batch.quantity)
    return !isNaN(qty) && qty > 0
  })
  
  if (validBatches.length === 0) {
    showToast('请输入有效的数量')
    return false
  }
  
  return true
}

const calculateExpiryDate = (productionDate, validDays, validMonths) => {
  if (!productionDate) return ''
  
  const date = new Date(productionDate)
  
  if (validDays) {
    date.setDate(date.getDate() + parseInt(validDays))
  } else if (validMonths) {
    date.setMonth(date.getMonth() + parseInt(validMonths))
  } else {
    return ''
  }
  
  return formatDateStr(date)
}

const formatDateStr = (date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const calculateValidDays = (productionDate, expiryDate) => {
  if (!productionDate || !expiryDate) return null
  const prod = new Date(productionDate)
  const expiry = new Date(expiryDate)
  const diffMs = expiry - prod
  return Math.round(diffMs / (1000 * 60 * 60 * 24))
}

const autoCalcBatch = (batch) => {
  const { productionDate, expiryDate, validDays, validMonths } = batch

  if (productionDate && (validDays || validMonths) && !expiryDate) {
    const expiry = calculateExpiryDate(productionDate, validDays, validMonths)
    if (expiry) return { ...batch, expiryDate: expiry }
  }

  if (productionDate && expiryDate && !validDays && !validMonths) {
    const days = calculateValidDays(productionDate, expiryDate)
    if (days !== null && days > 0) {
      if (days % 30 === 0) {
        return { ...batch, validMonths: String(days / 30), validDays: '' }
      }
      return { ...batch, validDays: String(days), validMonths: '' }
    }
  }

  return batch
}

const handleInput = (page, e, field) => {
  const value = e.detail.value
  page.setData({
    [`form.${field}`]: value
  })
}

const handleBatchInput = (page, e, batchIndex, field) => {
  const value = e.detail.value
  const { batches } = page.data.form
  
  const newBatches = batches.map((batch, index) => {
    if (index === batchIndex) {
      return { ...batch, [field]: value }
    }
    return batch
  })
  
  if (field === 'validDays' || field === 'validMonths' || field === 'productionDate') {
    const updated = autoCalcBatch(newBatches[batchIndex])
    if (updated !== newBatches[batchIndex]) {
      newBatches[batchIndex] = updated
    }
  }
  
  page.setData({ 'form.batches': newBatches })
}

const handleBatchDateChange = (page, e, batchIndex, field) => {
  const value = e.detail.value
  const today = getTodayStr()
  const batch = page.data.form.batches[batchIndex]

  if (field === 'productionDate' && value > today) {
    const fallback = batch.purchaseDate || ''
    page.setData({ [`form.batches[${batchIndex}].productionDate`]: fallback })
    showToast('生产日期不能是未来，已填为购买日期')
    return
  }

  if (field === 'productionDate' && batch.purchaseDate && value > batch.purchaseDate) {
    page.setData({ [`form.batches[${batchIndex}].productionDate`]: batch.purchaseDate })
    showToast('生产日期不能晚于购买日期，已填为购买日期')
    return
  }

  if (field === 'productionDate' && batch.expiryDate && value >= batch.expiryDate) {
    page.setData({ [`form.batches[${batchIndex}].productionDate`]: '' })
    showToast('生产日期不能晚于到期日')
    return
  }

  if (field === 'expiryDate' && batch.productionDate && value <= batch.productionDate) {
    page.setData({ [`form.batches[${batchIndex}].expiryDate`]: '' })
    showToast('到期日不能早于生产日期')
    return
  }

  if (field === 'purchaseDate' && value > today) {
    page.setData({ [`form.batches[${batchIndex}].purchaseDate`]: today })
    showToast('购买日期不能是未来，已填为今天')
    return
  }

  if (field === 'purchaseDate' && batch.productionDate && value < batch.productionDate) {
    page.setData({ [`form.batches[${batchIndex}].purchaseDate`]: batch.productionDate })
    showToast('购买日期不能早于生产日期，已填为生产日期')
    return
  }

  page.setData({ [`form.batches[${batchIndex}].${field}`]: value })

  if (field === 'productionDate' || field === 'expiryDate') {
    const updated = { ...batch, [field]: value }
    if (updated.productionDate && updated.expiryDate && !updated.validDays && !updated.validMonths) {
      const diff = Math.round((new Date(updated.expiryDate) - new Date(updated.productionDate)) / (1000 * 60 * 60 * 24))
      if (diff > 0 && diff % 30 === 0) {
        page.setData({ [`form.batches[${batchIndex}].validMonths`]: String(diff / 30), [`form.batches[${batchIndex}].validDays`]: '' })
      } else if (diff > 0) {
        page.setData({ [`form.batches[${batchIndex}].validDays`]: String(diff), [`form.batches[${batchIndex}].validMonths`]: '' })
      }
    }
    if (field === 'productionDate' && updated.productionDate && (updated.validDays || updated.validMonths) && !updated.expiryDate) {
      const date = new Date(updated.productionDate)
      if (updated.validDays) {
        date.setDate(date.getDate() + parseInt(updated.validDays))
      } else {
        date.setMonth(date.getMonth() + parseInt(updated.validMonths))
      }
      page.setData({ [`form.batches[${batchIndex}].expiryDate`]: formatDateStr(date) })
    }
  }
}

const handleClearBatchDate = (page, e) => {
  const { field } = e.currentTarget.dataset
  const { batchIndex } = e.currentTarget.dataset
  page.setData({ [`form.batches[${batchIndex || 0}].${field}`]: '' })
}

const handleValidityInput = (page, e) => {
  const value = e.detail.value
  const num = parseInt(value)
  if (value && (isNaN(num) || num <= 0)) {
    page.setData({
      'form.batches[0].validDays': '',
      'form.batches[0].validMonths': '',
      'form.batches[0].expiryDate': ''
    })
    showToast('有效期必须大于0')
    return
  }

  const unit = page.data.validityUnit
  const field = unit === '月' ? 'validMonths' : 'validDays'
  const otherField = unit === '月' ? 'validDays' : 'validMonths'
  
  page.setData({
    [`form.batches[0].${field}`]: value,
    [`form.batches[0].${otherField}`]: ''
  })

  const batch = { ...page.data.form.batches[0], [field]: value, [otherField]: '' }
  if (batch.productionDate && value) {
    const date = new Date(batch.productionDate)
    if (unit === '天') {
      date.setDate(date.getDate() + num)
    } else {
      date.setMonth(date.getMonth() + num)
    }
    page.setData({ 'form.batches[0].expiryDate': formatDateStr(date) })
  }
}

const handleToggleValidityUnit = (page) => {
  const newUnit = page.data.validityUnit === '天' ? '月' : '天'
  const oldField = page.data.validityUnit === '天' ? 'validDays' : 'validMonths'
  const newField = newUnit === '天' ? 'validDays' : 'validMonths'
  const oldValue = page.data.form.batches[0][oldField]

  page.setData({
    validityUnit: newUnit,
    [`form.batches[0].${oldField}`]: '',
    [`form.batches[0].${newField}`]: oldValue || ''
  })
}

const handleCategoryChange = (page, e) => {
  const index = e.detail.value
  const category = CATEGORIES[index]
  page.setData({
    categoryIndex: index,
    'form.category': category.id
  })
}

const prepareBatchForCopy = (batch) => {
  let validDays = batch.validDays || null
  let validMonths = batch.validMonths || null
  if (!validDays && !validMonths && batch.productionDate && batch.expiryDate) {
    const diff = Math.round((new Date(batch.expiryDate) - new Date(batch.productionDate)) / (1000 * 60 * 60 * 24))
    if (diff > 0 && diff % 30 === 0) {
      validMonths = String(diff / 30)
    } else if (diff > 0) {
      validDays = String(diff)
    }
  }
  return {
    quantity: batch.quantity,
    purchaseDate: null,
    productionDate: null,
    expiryDate: null,
    validDays,
    validMonths
  }
}

// 单批次模型防御：即使数据中意外出现多批次，也只取最早到期的一条批次，避免产生表单不可见的隐藏批次
const pickBatchForCopy = (batches) => {
  const list = Array.isArray(batches) ? batches.filter(Boolean) : []
  if (list.length === 0) return []
  const earliest = list.reduce((a, b) => {
    const da = a.expiryDate || '9999-12-31'
    const dbv = b.expiryDate || '9999-12-31'
    return da <= dbv ? a : b
  })
  return [prepareBatchForCopy(earliest)]
}

module.exports = {
  CATEGORIES,
  prepareBatchForCopy,
  pickBatchForCopy,
  getTodayStr,
  createEmptyForm,
  itemToForm,
  formToItem,
  validateForm,
  calculateExpiryDate,
  handleInput,
  handleBatchInput,
  handleBatchDateChange,
  handleClearBatchDate,
  handleValidityInput,
  handleToggleValidityUnit,
  handleCategoryChange
}
