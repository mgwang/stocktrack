const { settingsApi } = require('./db')
const { showToast } = require('./helpers')

const CATEGORIES = [
  { id: 'food', name: '食品', icon: '🍎' },
  { id: 'cosmetic', name: '化妆品', icon: '💄' },
  { id: 'medicine', name: '药品', icon: '💊' },
  { id: 'daily', name: '日用品', icon: '🧴' },
  { id: 'other', name: '其他', icon: '📦' },
  { id: 'storedcard', name: '储值卡', icon: '💳' }
]

const createEmptyForm = () => {
  // 获取今天的日期
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  const todayStr = `${year}-${month}-${day}`
  
  return {
    name: '',
    category: '',
    unit: '',
    price: '',
    location: '',
    user: '',
    tagsStr: '',
    customField1: '',
    customField2: '',
    customField3: '',
    remark: '',
    batches: [{
      quantity: '1',  // 默认数量为1
      productionDate: '',
      expiryDate: '',
      purchaseDate: todayStr,  // 默认购买日期为今天
      validDays: '',
      validMonths: ''
    }]
  }
}

const createEmptyBatch = () => {
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  const todayStr = `${year}-${month}-${day}`
  
  return {
    quantity: '1',
    productionDate: '',
    expiryDate: '',
    purchaseDate: todayStr,
    validDays: '',
    validMonths: ''
  }
}

const itemToForm = (item) => {
  return {
    name: item.name || '',
    category: item.category || '',
    unit: item.unit || '',
    price: item.price || '',
    location: item.location || '',
    user: item.user || '',
    tagsStr: item.tags ? item.tags.join(', ') : '',
    customField1: item.customFields?.field1 || '',
    customField2: item.customFields?.field2 || '',
    customField3: item.customFields?.field3 || '',
    remark: item.remark || '',
    batches: (item.batches || []).map(batch => ({
      quantity: batch.quantity || '',
      productionDate: batch.productionDate || '',
      expiryDate: batch.expiryDate || '',
      purchaseDate: batch.purchaseDate || '',
      validDays: '',
      validMonths: ''
    }))
  }
}

const formToItem = (form, spaceId = '') => {
  const tags = form.tagsStr 
    ? form.tagsStr.split(/[,，]/).map(t => t.trim()).filter(t => t) 
    : []
  
  const customFields = {}
  if (form.customField1) customFields.field1 = form.customField1
  if (form.customField2) customFields.field2 = form.customField2
  if (form.customField3) customFields.field3 = form.customField3

  const batches = form.batches.map(batch => {
    const quantity = parseInt(batch.quantity) || 0
    return {
      quantity,
      productionDate: batch.productionDate || null,
      expiryDate: batch.expiryDate || null,
      purchaseDate: batch.purchaseDate || null
    }
  }).filter(batch => batch.quantity > 0)

  return {
    name: form.name.trim(),
    category: form.category || '',
    unit: form.unit || '',
    price: form.price ? parseFloat(form.price) : null,
    location: form.location || '',
    user: form.user || '',
    tags,
    customFields: Object.keys(customFields).length > 0 ? customFields : null,
    remark: form.remark || '',
    batches,
    spaceId: spaceId
  }
}

const validateForm = (form) => {
  if (!form.name || !form.name.trim()) {
    showToast('请输入物品名称')
    return false
  }
  
  const validBatches = form.batches.filter(batch => {
    const qty = parseInt(batch.quantity)
    return qty && qty > 0
  })
  
  if (validBatches.length === 0) {
    showToast('请至少添加一个有效批次')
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
  
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const loadCustomFieldLabels = async (page) => {
  try {
    const settings = await settingsApi.get()
    if (settings) {
      page.setData({
        customField1Label: settings.customField1 || '',
        customField2Label: settings.customField2 || '',
        customField3Label: settings.customField3 || ''
      })
    }
  } catch (e) {
    console.error('加载自定义字段标签失败', e)
  }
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
  
  page.setData({
    'form.batches': newBatches
  })
  
  if (field === 'validDays' || field === 'validMonths' || field === 'productionDate') {
    const updatedBatch = newBatches[batchIndex]
    const expiryDate = calculateExpiryDate(updatedBatch.productionDate, updatedBatch.validDays, updatedBatch.validMonths)
    if (expiryDate) {
      newBatches[batchIndex] = { ...updatedBatch, expiryDate }
      page.setData({ 'form.batches': newBatches })
    }
  }
}

const handleDateChange = (page, e, field) => {
  const value = e.detail.value
  page.setData({
    [`form.${field}`]: value
  })
}

const handleBatchDateChange = (page, e, batchIndex, field) => {
  const value = e.detail.value
  const { batches } = page.data.form
  
  const newBatches = batches.map((batch, index) => {
    if (index === batchIndex) {
      return { ...batch, [field]: value }
    }
    return batch
  })
  
  page.setData({
    'form.batches': newBatches
  })
  
  if (field === 'productionDate') {
    const updatedBatch = newBatches[batchIndex]
    const expiryDate = calculateExpiryDate(updatedBatch.productionDate, updatedBatch.validDays, updatedBatch.validMonths)
    if (expiryDate) {
      newBatches[batchIndex] = { ...updatedBatch, expiryDate }
      page.setData({ 'form.batches': newBatches })
    }
  }
}

const handleCategoryChange = (page, e) => {
  const index = e.detail.value
  const category = CATEGORIES[index]
  page.setData({
    categoryIndex: index,
    'form.category': category.id
  })
}

const addBatch = (page) => {
  const { batches } = page.data.form
  page.setData({
    'form.batches': [...batches, createEmptyBatch()]
  })
}

const removeBatch = (page, batchIndex) => {
  const { batches } = page.data.form
  if (batches.length <= 1) {
    showToast('至少保留一个批次')
    return
  }
  const newBatches = batches.filter((_, index) => index !== batchIndex)
  page.setData({
    'form.batches': newBatches
  })
}

module.exports = {
  CATEGORIES,
  createEmptyForm,
  createEmptyBatch,
  itemToForm,
  formToItem,
  validateForm,
  calculateExpiryDate,
  loadCustomFieldLabels,
  handleInput,
  handleBatchInput,
  handleDateChange,
  handleBatchDateChange,
  handleCategoryChange,
  addBatch,
  removeBatch
}