const { itemApi, archiveApi, userApi } = require('../../utils/db')
const { showToast } = require('../../utils/helpers')
const {
  CATEGORIES,
  getTodayStr,
  createEmptyForm,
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
    form: createEmptyForm(),
    categories: CATEGORIES,
    categoryIndex: -1,
    copyArchiveId: '',
    validityUnit: '天',
    today: getTodayStr(),
    userOptions: [],
    userIds: [],
    userIndex: -1
  },

  onLoad: async function (options) {
    await this.loadMembers()
    this.initPage(options)
  },

  loadMembers: async function () {
    try {
      const users = await userApi.getAll()
      const userOptions = users.map(u => u.nickName)
      // owner_id 规则：登录用户用 openid，手动添加的成员用 _id
      const userIds = users.map(u => u.openid || u._id)
      this.setData({ userOptions, userIds })
    } catch (e) {
      console.error('加载成员列表失败', e)
    }
  },

  initPage: async function (options) {
    let copyItem = null
    try {
      if (options.copyKey) {
        copyItem = wx.getStorageSync(options.copyKey) || null
        try { wx.removeStorageSync(options.copyKey) } catch (err) {}
      }
    } catch (e) {
      console.error('加载复制数据失败', e)
    }

    if (copyItem) {
      if (copyItem._archiveId) this.setData({ copyArchiveId: copyItem._archiveId })
      this.loadCopyData(copyItem)
    } else {
      // 新增物品时默认归属当前登录用户
      const userInfo = wx.getStorageSync('userInfo')
      if (userInfo && userInfo.nickName) {
        const userIndex = this.data.userOptions.indexOf(userInfo.nickName)
        this.setData({
          'form.user': userInfo.nickName,
          'form.ownerId': userIndex >= 0 ? this.data.userIds[userIndex] : '',
          userIndex
        })
      }
    }
  },

  loadCopyData: function (item) {
    const form = itemToForm(item)
    const categoryIndex = CATEGORIES.findIndex(c => c.id === item.category)

    // 复制时保留 owner_id，并在成员列表中匹配索引
    const userIndex = form.ownerId
      ? this.data.userIds.indexOf(form.ownerId)
      : (form.user ? this.data.userOptions.indexOf(form.user) : -1)

    this.setData({
      'form.name': form.name,
      'form.category': form.category,
      'form.unit': form.unit,
      'form.price': form.price,
      'form.location': form.location,
      'form.user': form.user,
      'form.ownerId': form.ownerId,
      'form.tagsStr': form.tagsStr,
      'form.remark': form.remark,
      categoryIndex: categoryIndex >= 0 ? categoryIndex : -1,
      userIndex: userIndex >= 0 ? userIndex : -1
    })

    if (form.batches && form.batches.length > 0) {
      const batch = form.batches[0]
      this.setData({
        'form.batches[0].quantity': batch.quantity,
        'form.batches[0].productionDate': batch.productionDate,
        'form.batches[0].expiryDate': batch.expiryDate,
        'form.batches[0].purchaseDate': batch.purchaseDate,
        'form.batches[0].validDays': batch.validDays,
        'form.batches[0].validMonths': batch.validMonths
      })

      const unit = batch.validMonths ? '月' : '天'
      this.setData({ validityUnit: unit })
    }
  },

  onClearCategory: function () {
    this.setData({ categoryIndex: -1, 'form.category': '' })
  },

  onInput: function (e) {
    handleInput(this, e, e.currentTarget.dataset.field)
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
  },

  onBatchDateChange: function (e) {
    handleBatchDateChange(this, e, 0, e.currentTarget.dataset.field)
  },

  onClearBatchDate: function (e) {
    handleClearBatchDate(this, e)
  },

  onValidityInput: function (e) {
    handleValidityInput(this, e)
  },

  onToggleValidityUnit: function () {
    handleToggleValidityUnit(this)
  },

  onSubmit: async function () {
    if (!validateForm(this.data.form)) return

    try {
      const itemData = formToItem(this.data.form)
      const userInfo = wx.getStorageSync('userInfo')
      if (userInfo && userInfo.avatarUrl) {
        itemData.avatarUrl = userInfo.avatarUrl
      }

      await itemApi.add(itemData)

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
