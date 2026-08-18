const { itemApi, archiveApi, userApi } = require('../../utils/db')
const { 
  calculateRemainingPercentage, 
  getBatchExpiryStatus, 
  calculateTotalQuantity, 
  calculateTotalValue,
  showToast 
} = require('../../utils/helpers')
const { 
  CATEGORIES, 
  getTodayStr,
  itemToForm, 
  formToItem, 
  validateForm, 
  handleInput,
  handleBatchInput,
  handleBatchDateChange,
  handleClearBatchDate,
  handleValidityInput,
  handleToggleValidityUnit,
  handleCategoryChange
} = require('../../utils/itemForm')

Page({
  data: {
    item: null,
    form: {},
    categories: CATEGORIES,
    categoryIndex: -1,
    totalQuantity: 0,
    totalValue: null,
    batchStats: {},
    validityUnit: '天',
    today: getTodayStr(),
    userOptions: [],
    userIds: [],
    userIndex: -1
  },

  onLoad: async function (options) {
    await this.loadMembers()
    if (options.id) {
      await this.loadItem(options.id)
    }
  },

  loadMembers: async function () {
    try {
      const users = await userApi.getAll()
      const userOptions = users.map(u => u.nickName)
      const userIds = users.map(u => u.openid || u._id)
      this.setData({ userOptions, userIds })
    } catch (e) {
      console.error('加载成员列表失败', e)
    }
  },

  loadItem: async function (id) {
    try {
      const item = await itemApi.getById(id)
      
      const categoryIndex = CATEGORIES.findIndex(c => c.id === item.category)
      
      const form = itemToForm(item)
      
      const totalQuantity = calculateTotalQuantity(item.batches)
      const totalValue = calculateTotalValue(item.price, item.batches)
      
      const batchStats = item.batches?.map((batch) => ({
        ...getBatchExpiryStatus(batch),
        remainingPercentage: batch.productionDate 
          ? calculateRemainingPercentage(batch.productionDate, batch.expiryDate)
          : null
      })) || []

      const batch = form.batches[0] || {}
      const unit = batch.validMonths ? '月' : '天'
      
      const userIndex = form.ownerId
        ? this.data.userIds.indexOf(form.ownerId)
        : (form.user ? this.data.userOptions.indexOf(form.user) : -1)

      this.setData({
        item,
        form,
        categoryIndex,
        totalQuantity,
        totalValue,
        batchStats,
        validityUnit: unit,
        userIndex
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

  onClearCategory: function () {
    this.setData({ categoryIndex: -1, 'form.category': '' })
  },

  onCategoryChange: function (e) {
    handleCategoryChange(this, e)
  },

  onUserChange: function (e) {
    const index = e.detail.value
    this.setData({
      userIndex: index,
      'form.user': this.data.userOptions[index] || '',
      'form.ownerId': this.data.userIds[index] || ''
    })
  },

  onClearUser: function () {
    this.setData({ userIndex: -1, 'form.user': '', 'form.ownerId': '' })
  },

  onBatchInput: function (e) {
    handleBatchInput(this, e, 0, e.currentTarget.dataset.field)
    this.updateStats()
  },

  onBatchDateChange: function (e) {
    handleBatchDateChange(this, e, 0, e.currentTarget.dataset.field)
    this.updateStats()
  },

  onClearBatchDate: function (e) {
    handleClearBatchDate(this, e)
  },

  onValidityInput: function (e) {
    handleValidityInput(this, e)
    this.updateStats()
  },

  onToggleValidityUnit: function () {
    handleToggleValidityUnit(this)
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
      const { item, form } = this.data
      const itemData = formToItem(form)
      const userInfo = wx.getStorageSync('userInfo')
      if (userInfo && userInfo.avatarUrl) {
        itemData.avatarUrl = userInfo.avatarUrl
      }

      await itemApi.update(item._id, itemData)
      showToast('更新成功')
      wx.navigateBack()
    } catch (e) {
      console.error('更新物品失败', e)
      showToast('更新失败，请重试')
    }
  },

  onCancel: function () {
    wx.navigateBack()
  },

  onArchive: async function () {
    wx.showModal({
      title: '确认归档',
      content: '归档后物品将移至归档列表，确定归档？',
      confirmColor: '#e74c3c',
      success: async (res) => {
        if (!res.confirm) return
        try {
          const { item } = this.data
          await itemApi.archive(item._id)
          showToast('已归档')
          wx.navigateBack()
        } catch (e) {
          console.error('归档失败', e)
          showToast('归档失败，请重试')
        }
      }
    })
  }
})
