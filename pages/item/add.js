const { itemApi, spaceApi, archiveApi } = require('../../utils/db')
const { showToast } = require('../../utils/helpers')
const { 
  CATEGORIES, 
  createEmptyForm, 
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
    form: createEmptyForm(),
    categories: CATEGORIES,
    categoryIndex: -1,
    customField1Label: '',
    customField2Label: '',
    customField3Label: '',
    showMore: false,
    showBatches: false,
    spaceOptions: [],
    spaceIndex: -1
    ,copyArchiveId: ''
  },

  onLoad: async function (options) {
    loadCustomFieldLabels(this)
    await this.loadSpaces()
    
    // support both copy via URL or via storage key
    let copyItem = null
    try {
      if (options.copyKey) {
        copyItem = wx.getStorageSync(options.copyKey) || null
        // cleanup storage to avoid lingering data
        try { wx.removeStorageSync(options.copyKey) } catch (err) {}
      } else if (options.copy) {
        copyItem = JSON.parse(decodeURIComponent(options.copy))
      }
    } catch (e) {
      console.error('加载复制数据失败', e)
    }

    if (copyItem) {
      if (copyItem._archiveId) this.setData({ copyArchiveId: copyItem._archiveId })
      // ensure spaceId is empty so default is no space
      copyItem.spaceId = ''
      this.loadCopyData(copyItem)
    }
  },

  loadCopyData: function (item) {
    const form = itemToForm(item)
    const spaceIndex = this.data.spaceOptions.findIndex(s => s.id === item.spaceId)
    const categoryIndex = CATEGORIES.findIndex(c => c.id === item.category)
    
    this.setData({
      form,
      spaceIndex: spaceIndex >= 0 ? spaceIndex : -1,
      categoryIndex: categoryIndex >= 0 ? categoryIndex : -1,
      showMore: true,
      showBatches: item.batches && item.batches.length > 1
    })
  },

  onClearCategory: function () {
    this.setData({ categoryIndex: -1, 'form.category': '' })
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
      
      const app = getApp()
      if (app.globalData.currentSpaceId) {
        const index = spaces.findIndex(s => s._id === app.globalData.currentSpaceId)
        if (index >= 0) {
          this.setData({ spaceIndex: index })
        }
      }
    } catch (e) {
      console.error('加载空间列表失败', e)
    }
  },

  onSpaceChange: function (e) {
    const index = e.detail.value
    this.setData({ spaceIndex: index })
  },

  onClearSpace: function () {
    this.setData({ spaceIndex: -1 })
  },

  onToggleMore: function () {
    this.setData({ showMore: !this.data.showMore })
  },

  onToggleBatches: function () {
    this.setData({ showBatches: !this.data.showBatches })
  },

  onInput: function (e) {
    handleInput(this, e, e.currentTarget.dataset.field)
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
    
    this.setData({ 'form.batches': newBatches })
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
    
    this.setData({ 'form.batches': newBatches })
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

  onAddBatch: function () {
    addBatch(this)
  },

  onRemoveBatch: function (e) {
    const batchIndex = parseInt(e.currentTarget.dataset.index)
    removeBatch(this, batchIndex)
  },

  onSubmit: async function () {
    if (!validateForm(this.data.form)) return

    try {
      const { spaceOptions, spaceIndex } = this.data
      const spaceId = spaceIndex >= 0 ? spaceOptions[spaceIndex].id : ''
      
      const itemData = formToItem(this.data.form, spaceId)
      
      await itemApi.add(itemData)

      // if this item was created from an archive, remove the archive record now
      if (this.data.copyArchiveId) {
        try {
          await archiveApi.delete(this.data.copyArchiveId)
        } catch (err) {
          console.error('删除归档记录失败', err)
        }
      }

      showToast('添加成功')
      wx.navigateBack()
    } catch (e) {
      console.error('添加物品失败', e)
      showToast('添加失败，请重试')
    }
  },

  onCancel: function () {
    wx.navigateBack()
  }
})