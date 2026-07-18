const { itemApi, spaceApi, reminderApi } = require('../../utils/db')
const { CATEGORIES } = require('../../utils/categories')
const { 
  formatDate, 
  formatDateTime, 
  calculateTotalQuantity, 
  calculateTotalValue,
  getItemExpiryStatus, 
  getBatchExpiryStatus,
  getCategoryInfo, 
  showToast, 
  showModal, 
  sortItems,
  getPurchaseTimeDesc
} = require('../../utils/helpers')

Page({
  data: {
    items: [],
    spaces: [],
    spaceOptions: [],
    currentSpaceId: null,
    currentSpaceName: '全部空间',
    spaceIndex: 0,
    keyword: '',
    categories: CATEGORIES,
    sortBy: 'expiry',
    sortOrder: 'asc',
    sortLabel: '到期日',
    expiryFilter: '',
    reminders: [],
    stats: {
      totalCount: 0,
      expiringCount: 0,
      expiredCount: 0,
      totalValue: 0
    },
    batchMode: false,
    selectedIds: [],
    showFilterPanel: false,
    showSortPanel: false,
    currentFilter: '',
    selectedSpaces: [],
    selectedCategories: [],
    selectedBrands: [],
    selectedUsers: [],
    spaceFilterOptions: [],
    categoryFilterOptions: CATEGORIES,
    selectedTags: [],
    tagFilterOptions: [],
    brandFilterOptions: [],
    userFilterOptions: [],
    activeFilterCount: 0
  },

  onLoad: function () {
    this.loadSpaces()
    this.loadItems()
    this.loadReminders()
  },

  onShow: function () {
    this.loadItems()
    this.loadReminders()
  },

  loadSpaces: async function () {
    try {
      const spaces = await spaceApi.getAll()
      const spaceOptions = [{ id: '', name: '全部空间', icon: '🏠' }, ...spaces]
      const spaceFilterOptions = spaces.map(s => ({ id: s._id, name: s.name }))
      this.setData({ spaces, spaceOptions, spaceFilterOptions })
    } catch (e) {
      console.error('加载空间失败', e)
      showToast('加载空间失败，请检查网络')
    }
  },

  loadItems: async function () {
    try {
      let items = await itemApi.getAll(this.data.currentSpaceId)
      
      const brands = new Set()
      const users = new Set()
      const tags = new Set()
      
      items.forEach(item => {
        if (item.customFields?.field1) brands.add(item.customFields.field1)
        if (item.user) users.add(item.user)
        if (item.tags && item.tags.length > 0) {
          item.tags.forEach(t => tags.add(t))
        }
      })
      
      this.setData({
        brandFilterOptions: Array.from(brands),
        userFilterOptions: Array.from(users)
      })

      this.setData({
        tagFilterOptions: Array.from(tags)
      })
      
      items = items.map(item => {
        const totalQuantity = calculateTotalQuantity(item.batches)
        const totalValue = calculateTotalValue(item.price, item.batches)
        
        const batchExpiryStatuses = item.batches?.map(batch => {
          const expiryStatus = getBatchExpiryStatus(batch)
          const remainingPercentage = batch.productionDate && batch.expiryDate
            ? ((new Date(batch.expiryDate) - new Date()) / (new Date(batch.expiryDate) - new Date(batch.productionDate))) * 100
            : null
          
          return {
            ...batch,
            expiryStatus,
            remainingPercentage: remainingPercentage !== null ? Math.max(0, Math.round(remainingPercentage)) : null
          }
        }) || []
        
        return {
          ...item,
          totalQuantity,
          totalValue,
          batchExpiryStatuses,
          selected: false
        }
      })

      if (this.data.selectedSpaces.length > 0) {
        items = items.filter(item => this.data.selectedSpaces.indexOf(item.spaceId) >= 0)
      }

      if (this.data.selectedCategories.length > 0) {
        items = items.filter(item => this.data.selectedCategories.indexOf(item.category) >= 0)
      }

      if (this.data.selectedBrands.length > 0) {
        items = items.filter(item => this.data.selectedBrands.indexOf(item.customFields?.field1) >= 0)
      }

      if (this.data.selectedUsers.length > 0) {
        items = items.filter(item => this.data.selectedUsers.indexOf(item.user) >= 0)
      }

      if (this.data.selectedTags.length > 0) {
        items = items.filter(item => item.tags && item.tags.some(t => this.data.selectedTags.indexOf(t) >= 0))
      }

      if (this.data.keyword) {
        items = items.filter(item => item.name && item.name.toLowerCase().indexOf(this.data.keyword.toLowerCase()) >= 0)
      }

      // apply expiry filter if present
      if (this.data.expiryFilter === 'expiring') {
        items = items.filter(item =>
          item.batchExpiryStatuses.some(batch => ['urgent', 'warning', 'today'].indexOf(batch.expiryStatus.status) >= 0)
        )
      } else if (this.data.expiryFilter === 'expired') {
        items = items.filter(item =>
          item.batchExpiryStatuses.some(batch => batch.expiryStatus.status === 'expired')
        )
      }

      items = sortItems(items, this.data.sortBy, this.data.sortOrder)

      const expiringCount = items.filter(item =>
        item.batchExpiryStatuses.some(batch => ['urgent', 'warning', 'today'].indexOf(batch.expiryStatus.status) >= 0)
      ).length

      const expiredCount = items.filter(item => 
        item.batchExpiryStatuses.some(batch => batch.expiryStatus.status === 'expired')
      ).length

      const totalValue = items.reduce((sum, item) => sum + (item.totalValue || 0), 0)

      this.setData({
        items,
        stats: {
          totalCount: items.length,
          expiringCount,
          expiredCount,
          totalValue: parseFloat(totalValue.toFixed(2))
        }
      })
    } catch (e) {
      console.error('加载物品失败', e)
      showToast('加载物品失败，请检查网络')
    }
  },

  loadReminders: async function () {
    try {
      const reminders = await reminderApi.getUnread()
      this.setData({ reminders })
    } catch (e) {
      console.error('加载提醒失败', e)
      showToast('加载提醒失败')
    }
  },

  onSpaceSelect: function () {
    wx.navigateTo({ url: '/pages/space/list?select=1' })
  },

  onSpaceChange: function (e) {
    const index = e.detail.value
    const option = this.data.spaceOptions[index]
    this.setData({
      spaceIndex: index,
      currentSpaceId: option.id,
      currentSpaceName: option.name
    })
    this.loadItems()
  },

  onAddItem: function () {
    wx.navigateTo({ url: '/pages/item/add' })
  },

  onSearchInput: function (e) {
    this.setData({ keyword: e.detail.value })
  },

  onSearch: function () {
    this.loadItems()
  },

  onToggleFilter: function (e) {
    const filter = e.currentTarget.dataset.filter
    if (this.data.showFilterPanel && this.data.currentFilter === filter) {
      this.setData({ showFilterPanel: false, currentFilter: '' })
    } else {
      this.setData({ showFilterPanel: true, currentFilter: filter })
    }
  },

  onToggleFilterPanel: function () {
    this.setData({ 
      showFilterPanel: !this.data.showFilterPanel,
      showSortPanel: false 
    })
  },

  onToggleSortPanel: function () {
    this.setData({ 
      showSortPanel: !this.data.showSortPanel,
      showFilterPanel: false 
    })
  },

  onToggleFilterOption: function (e) {
    const { filter, value } = e.currentTarget.dataset
    
    if (!filter || !value) {
      console.error('Missing filter or value')
      return
    }
    
    const selectedKeyMap = {
      space: 'selectedSpaces',
      category: 'selectedCategories',
      brand: 'selectedBrands',
      user: 'selectedUsers',
      tag: 'selectedTags'
    }
    
    const selectedKey = selectedKeyMap[filter]
    if (!selectedKey) {
      console.error('Invalid filter:', filter)
      return
    }
    
    const selected = [...this.data[selectedKey]] || []

    const index = selected.indexOf(value)
    if (index >= 0) {
      selected.splice(index, 1)
    } else {
      selected.push(value)
    }
    
    this.setData({ 
      [selectedKey]: selected
    }, () => {
      this.updateActiveFilterCount()
    })
  },

  updateActiveFilterCount: function () {
    const activeFilterCount = this.data.selectedSpaces.length + 
      this.data.selectedCategories.length + 
      this.data.selectedBrands.length + 
      this.data.selectedUsers.length + 
      this.data.selectedTags.length
    
    this.setData({ activeFilterCount })
  },

  updateSortLabel: function () {
    const labels = {
      expiry: '到期日',
      purchase: '购买日期',
      production: '生产日期',
      price: '价格'
    }
    this.setData({ sortLabel: labels[this.data.sortBy] || '排序' })
  },

  onClearFilter: function () {
    this.setData({ 
      selectedSpaces: [],
      selectedCategories: [],
      selectedBrands: [],
      selectedUsers: []
    })
    this.updateActiveFilterCount()
  },

  onApplyFilter: function () {
    this.setData({ showFilterPanel: false, currentFilter: '' })
    this.loadItems()
  },

  onSortBy: function (e) {
    const sortBy = e.currentTarget.dataset.sort
    if (this.data.sortBy === sortBy) {
      this.setData({ sortOrder: this.data.sortOrder === 'asc' ? 'desc' : 'asc' })
    } else {
      this.setData({ sortBy, sortOrder: 'asc' })
    }
    this.setData({ showSortPanel: false })
    this.updateSortLabel()
    this.loadItems()
  },

  onItemTap: function (e) {
    const id = e.currentTarget.dataset.id
    if (this.data.batchMode) {
      this.onToggleSelect(e)
    } else {
      wx.navigateTo({ url: `/pages/item/edit?id=${id}` })
    }
  },

  onToggleSelect: function (e) {
    const id = e.currentTarget.dataset.id
    const items = this.data.items.map(item => {
      if (item._id === id) {
        return { ...item, selected: !item.selected }
      }
      return item
    })
    const selectedIds = items.filter(item => item.selected).map(item => item._id)
    this.setData({ items, selectedIds })
  },

  onBatchMode: function () {
    this.setData({ 
      batchMode: !this.data.batchMode,
      selectedIds: [] 
    })
    if (!this.data.batchMode) {
      this.setData({
        items: this.data.items.map(item => ({ ...item, selected: false }))
      })
    }
  },

  onBatchArchive: async function () {
    if (this.data.selectedIds.length === 0) {
      showToast('请选择要归档的物品')
      return
    }
    
    const confirmed = await new Promise(resolve => {
      wx.showModal({
        title: '批量归档',
        content: `确定要归档选中的 ${this.data.selectedIds.length} 件物品吗？`,
        success: res => resolve(res.confirm)
      })
    })
    
    if (!confirmed) return
    
    try {
      await itemApi.batchArchive(this.data.selectedIds)
      showToast('归档成功')
      this.setData({ batchMode: false, selectedIds: [] })
      this.loadItems()
    } catch (e) {
      console.error('批量归档失败', e)
      showToast('归档失败，请重试')
    }
  },

  onBatchDelete: async function () {
    if (this.data.selectedIds.length === 0) {
      showToast('请选择要删除的物品')
      return
    }
    
    const confirmed = await new Promise(resolve => {
      wx.showModal({
        title: '批量删除',
        content: `确定要删除选中的 ${this.data.selectedIds.length} 件物品吗？此操作不可恢复。`,
        success: res => resolve(res.confirm)
      })
    })
    
    if (!confirmed) return
    
    try {
      for (const id of this.data.selectedIds) {
        await itemApi.delete(id)
      }
      showToast('删除成功')
      this.setData({ batchMode: false, selectedIds: [] })
      this.loadItems()
    } catch (e) {
      console.error('批量删除失败', e)
      showToast('删除失败，请重试')
    }
  },

  onViewReminderItem: function (e) {
    const id = e.currentTarget.dataset.id
    if (id) {
      wx.navigateTo({ url: `/pages/item/edit?id=${id}` })
    }
  },

  onUpdateQuantity: async function (e) {
    if (e && typeof e.stopPropagation === 'function') {
      e.stopPropagation()
    }
    if (!this._updating) this._updating = {}
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || (e && e.target && e.target.dataset) || {}
    const id = ds.id || ds._id || 'unknown'
    const change = parseInt(ds.change || ds.delta || 0)
    if (id === 'unknown') {
      return
    }
    if (this._updating[id]) {
      return
    }

    // Optimistic UI update: update displayed items immediately
    const itemsCopy = this.data.items.map(it => ({ ...it }))
    const idx = itemsCopy.findIndex(it => it._id === id)
    if (idx === -1) return

    const itemCopy = { ...itemsCopy[idx] }
    const batches = itemCopy.batchExpiryStatuses || []

    if (batches.length === 0) {
      showToast('该物品没有批次信息')
      return
    }

    const sorted = [...batches].sort((a, b) => {
      if (!a.expiryDate) return 1
      if (!b.expiryDate) return -1
      return new Date(a.expiryDate) - new Date(b.expiryDate)
    })

    const targetExpiry = sorted[0].expiryDate
    const targetLocalIndex = batches.findIndex(b => b.expiryDate === targetExpiry && (parseInt(b.quantity) || 0) > 0)

    if (targetLocalIndex === -1) {
      showToast('没有可用的批次')
      return
    }

    // apply local change
    const newLocalBatches = batches.map((b, i) => i === targetLocalIndex ? { ...b, quantity: Math.max(0, (parseInt(b.quantity) || 0) + change) } : b)
    const remainingTotalLocal = newLocalBatches.reduce((s, b) => s + (parseInt(b.quantity) || 0), 0)
    itemCopy.batchExpiryStatuses = newLocalBatches
    itemCopy.totalQuantity = remainingTotalLocal
    itemsCopy[idx] = itemCopy
    this.setData({ items: itemsCopy })

    try {
      this._updating[id] = true
      // fetch full item and perform server update
      const item = await itemApi.getById(id)
      const serverBatches = item.batches || []

      const sortedServer = [...serverBatches].sort((a, b) => {
        if (!a.expiryDate) return 1
        if (!b.expiryDate) return -1
        return new Date(a.expiryDate) - new Date(b.expiryDate)
      })
      const targetServerIndex = serverBatches.findIndex(b => b.expiryDate === sortedServer[0].expiryDate && (parseInt(b.quantity) || 0) > 0)

      if (targetServerIndex === -1) {
        showToast('没有可用的批次')
        // reload to reflect server state
        this.loadItems()
        return
      }

      const newQuantity = Math.max(0, (serverBatches[targetServerIndex].quantity || 0) + change)
      await itemApi.updateBatchQuantity(id, targetServerIndex, newQuantity)

      // check remaining total on server
      const updatedBatches = [...serverBatches]
      updatedBatches[targetServerIndex] = { ...updatedBatches[targetServerIndex], quantity: newQuantity }
      const remainingTotal = updatedBatches.reduce((sum, b) => sum + (parseInt(b.quantity) || 0), 0)

      if (remainingTotal === 0) {
        await itemApi.archive(id)
        showToast('数量为0，物品已移至归档')
        this.loadItems()
        return
      }

      showToast('数量更新成功')
      this.loadItems()
    } catch (err) {
      console.error('更新数量失败', err)
      showToast('更新失败，已恢复显示')
      // revert to server state
      this.loadItems()
    } finally {
      this._updating[id] = false
    }
  },

  onCopyItem: async function (e) {
    try {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation()
    } catch (err) {}
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || (e && e.target && e.target.dataset) || {}
    const id = ds.id || ds._id
    if (!id) return

    try {
      const item = await itemApi.getById(id)
      if (!item) {
        showToast('物品不存在')
        return
      }

      // prepare copy: clear purchaseDate in batches and clear spaceId (new item defaults to no space)
      const copyItem = {
        ...item,
        spaceId: '',
        batches: (item.batches || []).map(b => ({ ...b, purchaseDate: null }))
      }

      const copyKey = `item_copy_${id}_${Date.now()}`
      try { wx.setStorageSync(copyKey, copyItem) } catch (err) { console.error('保存复制数据失败', err) }
      wx.navigateTo({ url: `/pages/item/add?copyKey=${copyKey}` })
    } catch (err) {
      console.error('复制物品失败', err)
      showToast('复制失败')
    }
  },

  onClearReminders: async function () {
    try {
      await reminderApi.markAllAsRead()
      this.loadReminders()
      showToast('已全部标记为已读')
    } catch (e) {
      console.error('清除提醒失败', e)
      showToast('操作失败')
    }
  },

  onViewExpiring: function () {
    // toggle expiring filter
    const next = this.data.expiryFilter === 'expiring' ? '' : 'expiring'
    this.setData({ expiryFilter: next })
    this.loadItems()
  },

  onViewExpired: function () {
    // toggle expired filter
    const next = this.data.expiryFilter === 'expired' ? '' : 'expired'
    this.setData({ expiryFilter: next })
    this.loadItems()
  },

  getCategoryInfo: function (categoryId) {
    return getCategoryInfo(categoryId)
  },

  formatDate: function (date) {
    return formatDate(date)
  },

  formatDateTime: function (date) {
    return formatDateTime(date)
  },

  getPurchaseTimeDesc: function (date) {
    return getPurchaseTimeDesc(date)
  }
})