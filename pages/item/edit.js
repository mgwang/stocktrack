const { itemApi, spaceApi } = require('../../utils/db')
const { 
  calculateRemainingPercentage, 
  getBatchExpiryStatus, 
  calculateTotalQuantity, 
  calculateTotalValue,
  showToast 
} = require('../../utils/helpers')
const { 
  CATEGORIES, 
  itemToForm, 
  formToItem, 
  validateForm, 
  loadCustomFieldLabels,
  handleInput,
  addBatch,
  removeBatch
} = require('../../utils/itemForm')

Page({
  data: {
    item: null,
    form: {},
    categories: CATEGORIES,
    categoryIndex: -1,
    customField1Label: '',
    customField2Label: '',
    customField3Label: '',
    totalQuantity: 0,
    totalValue: null,
    batchStats: {},
    spaceOptions: [],
    spaceIndex: -1,
    showMore: false,
    showBatches: false
  },

  onLoad: async function (options) {
    await this.loadSpaces()
    if (options.id) {
      await this.loadItem(options.id)
    }
    loadCustomFieldLabels(this)
  },

  loadSpaces: async function () {
    try {
      const spaces = await spaceApi.getAll()
      this.setData({
        spaceOptions: spaces.map(s => ({
          id: s._id,
          name: s.name,
          icon: s.icon || s.name.charAt(0)
        }))
      })
    } catch (e) {
      console.error('加载空间列表失败', e)
    }
  },

  loadItem: async function (id) {
    try {
      const item = await itemApi.getById(id)
      
      const categoryIndex = CATEGORIES.findIndex(c => c.id === item.category)
      
      const form = itemToForm(item)
      
      const totalQuantity = calculateTotalQuantity(item.batches)
      const totalValue = calculateTotalValue(item.price, item.batches)
      
      const batchStats = item.batches?.map((batch, index) => ({
        ...getBatchExpiryStatus(batch),
        remainingPercentage: batch.productionDate 
          ? calculateRemainingPercentage(batch.productionDate, batch.expiryDate)
          : null
      })) || []

      const spaceIndex = this.data.spaceOptions.findIndex(s => s.id === item.spaceId)
      
      this.setData({
        item,
        form,
        categoryIndex,
        totalQuantity,
        totalValue,
        batchStats,
        spaceIndex
      })
    } catch (e) {
      console.error('加载物品失败', e)
      showToast('加载失败，请重试')
    }
  },

  onInput: function (e) {
    handleInput(this, e, e.currentTarget.dataset.field)
    
    if (e.currentTarget.dataset.field === 'price') {
      const totalValue = calculateTotalValue(this.data.form.price, this.data.form.batches)
      this.setData({ totalValue })
    }
  },

  onSpaceChange: function (e) {
    const index = e.detail.value
    this.setData({ spaceIndex: index })
  },

  onClearSpace: function () {
    this.setData({ spaceIndex: -1 })
  },

  onClearCategory: function () {
    this.setData({ categoryIndex: -1, 'form.category': '' })
  },

  onCategoryChange: function (e) {
    const index = e.detail.value
    const category = CATEGORIES[index]
    this.setData({
      categoryIndex: index,
      'form.category': category.id
    })
  },

  onBatchInput: function (e) {
    const { batchIndex, field } = e.currentTarget.dataset
    const value = e.detail.value
    const { batches } = this.data.form
    
    const newBatches = batches.map((batch, index) => {
      if (index === parseInt(batchIndex)) {
        const updated = { ...batch, [field]: value }
        
        if ((field === 'validDays' || field === 'validMonths' || field === 'productionDate') && updated.productionDate) {
          const prod = new Date(updated.productionDate)
          let expiry = new Date(prod)
          
          if (updated.validDays) {
            expiry.setDate(expiry.getDate() + parseInt(updated.validDays))
          } else if (updated.validMonths) {
            expiry.setMonth(expiry.getMonth() + parseInt(updated.validMonths))
          } else {
            return updated
          }
          
          const year = expiry.getFullYear()
          const month = String(expiry.getMonth() + 1).padStart(2, '0')
          const day = String(expiry.getDate()).padStart(2, '0')
          return { ...updated, expiryDate: `${year}-${month}-${day}` }
        }
        
        return updated
      }
      return batch
    })
    
    const totalQuantity = calculateTotalQuantity(newBatches)
    const totalValue = calculateTotalValue(this.data.form.price, newBatches)
    
    const batchStats = newBatches.map((batch) => ({
      ...getBatchExpiryStatus(batch),
      remainingPercentage: batch.productionDate 
        ? calculateRemainingPercentage(batch.productionDate, batch.expiryDate)
        : null
    }))
    
    this.setData({ 
      'form.batches': newBatches,
      totalQuantity,
      totalValue,
      batchStats
    })
  },

  onBatchDateChange: function (e) {
    const { batchIndex, field } = e.currentTarget.dataset
    const value = e.detail.value
    const { batches } = this.data.form
    
    const newBatches = batches.map((batch, index) => {
      if (index === parseInt(batchIndex)) {
        const updated = { ...batch, [field]: value }
        
        if (field === 'productionDate' && updated.productionDate) {
          const prod = new Date(updated.productionDate)
          let expiry = new Date(prod)
          
          if (updated.validDays) {
            expiry.setDate(expiry.getDate() + parseInt(updated.validDays))
          } else if (updated.validMonths) {
            expiry.setMonth(expiry.getMonth() + parseInt(updated.validMonths))
          } else {
            return updated
          }
          
          const year = expiry.getFullYear()
          const month = String(expiry.getMonth() + 1).padStart(2, '0')
          const day = String(expiry.getDate()).padStart(2, '0')
          return { ...updated, expiryDate: `${year}-${month}-${day}` }
        }
        
        return updated
      }
      return batch
    })
    
    const totalQuantity = calculateTotalQuantity(newBatches)
    const totalValue = calculateTotalValue(this.data.form.price, newBatches)
    
    const batchStats = newBatches.map((batch) => ({
      ...getBatchExpiryStatus(batch),
      remainingPercentage: batch.productionDate 
        ? calculateRemainingPercentage(batch.productionDate, batch.expiryDate)
        : null
    }))
    
    this.setData({ 
      'form.batches': newBatches,
      totalQuantity,
      totalValue,
      batchStats
    })
  },

  onClearBatchDate: function (e) {
    const { batchIndex, field } = e.currentTarget.dataset
    const { batches } = this.data.form
    
    const newBatches = batches.map((batch, index) => {
      if (index === parseInt(batchIndex)) {
        return { ...batch, [field]: '' }
      }
      return batch
    })
    
    this.setData({ 'form.batches': newBatches })
  },

  onToggleMore: function () {
    this.setData({ showMore: !this.data.showMore })
  },

  onToggleBatches: function () {
    this.setData({ showBatches: !this.data.showBatches })
  },

  onAddBatch: function () {
    addBatch(this)
    this.updateStats()
  },

  onRemoveBatch: function (e) {
    const batchIndex = parseInt(e.currentTarget.dataset.index)
    removeBatch(this, batchIndex)
    this.updateStats()
  },

  updateStats: function () {
    const { batches, price } = this.data.form
    const totalQuantity = calculateTotalQuantity(batches)
    const totalValue = calculateTotalValue(price, batches)
    
    const batchStats = batches.map((batch) => ({
      ...getBatchExpiryStatus(batch),
      remainingPercentage: batch.productionDate 
        ? calculateRemainingPercentage(batch.productionDate, batch.expiryDate)
        : null
    }))
    
    this.setData({ totalQuantity, totalValue, batchStats })
  },

  onSubmit: async function () {
    if (!validateForm(this.data.form)) return

    try {
      const { item, form, spaceOptions, spaceIndex } = this.data
      const spaceId = spaceIndex >= 0 ? spaceOptions[spaceIndex].id : ''
      const itemData = formToItem(form, spaceId)
      
      await itemApi.update(item._id, itemData)
      showToast('更新成功')
      wx.navigateBack()
    } catch (e) {
      console.error('更新物品失败', e)
      showToast('更新失败，请重试')
    }
  },

  onArchive: async function () {
    const confirmed = await new Promise(resolve => {
      wx.showModal({
        title: '确认归档',
        content: '确定要将此物品归档吗？归档后可以在归档页面查看和重新导入。',
        success: res => resolve(res.confirm)
      })
    })
    if (!confirmed) return

    try {
      await itemApi.archive(this.data.item._id)
      showToast('归档成功')
      wx.navigateBack()
    } catch (e) {
      console.error('归档失败', e)
      showToast('归档失败，请重试')
    }
  },

  onDelete: async function () {
    const confirmed = await new Promise(resolve => {
      wx.showModal({
        title: '确认删除',
        content: '确定要删除此物品吗？此操作不可恢复。',
        success: res => resolve(res.confirm)
      })
    })
    if (!confirmed) return

    try {
      await itemApi.delete(this.data.item._id)
      showToast('删除成功')
      wx.navigateBack()
    } catch (e) {
      console.error('删除失败', e)
      showToast('删除失败，请重试')
    }
  }
})