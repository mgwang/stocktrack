const { itemApi, userApi, settingsApi } = require('../../utils/db')
const { 
  formatDate, 
  calculateTotalQuantity, 
  calculateTotalValue,
  getItemExpiryStatus, 
  getBatchExpiryStatus,
  getCategoryInfo, 
  showToast, 
  showModal, 
  sortItems
} = require('../../utils/helpers')
const { pickBatchForCopy } = require('../../utils/itemForm')
const { buildFilterOptions, applyFilters, toggleFilterOption, updateFilterCount, clearFilter, toggleBatchMode, toggleSelect, selectAll } = require('../../utils/listHelper')

Page({
  data: {
    items: [],
    keyword: '',
    expiryFilter: '',
    showFilter: false,
    viewMode: 'card',
    batchMode: false,
    selectedIds: [],
    selectedUsers: [],
    selectedCategories: [],
    selectedLocations: [],
    selectedTags: [],
    filterOptions: {
      users: [],
      categories: [],
      locations: [],
      tags: []
    },
    activeFilterCount: 0,
    stats: {
      totalCount: 0,
      expiringCount: 0,
      expiredCount: 0,
      totalValue: 0
    }
  },

  onLoad: function () {
    const savedMode = wx.getStorageSync('viewMode') || 'card'
    const userInfo = wx.getStorageSync('userInfo') || {}
    this.setData({ viewMode: savedMode, currentUserAvatar: userInfo.avatarUrl || '', currentUserName: userInfo.nickName || '' })
    this.loadItems()
  },

  onShow: function () {
    const userInfo = wx.getStorageSync('userInfo') || {}
    if (userInfo.avatarUrl !== this.data.currentUserAvatar || userInfo.nickName !== this.data.currentUserName) {
      this.setData({ currentUserAvatar: userInfo.avatarUrl || '', currentUserName: userInfo.nickName || '' })
    }
    this.loadItems()
  },

  loadItems: async function () {
    try {
      let items = await itemApi.getAll()
      console.log('[loadItems] getAll 返回', items.length, '条')
      
      this.setData({ filterOptions: buildFilterOptions(this, items) })
      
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
          batchExpiryStatuses
        }
      })

      items = applyFilters(this, items)

      if (this.data.expiryFilter === 'expiring') {
        items = items.filter(item =>
          item.batchExpiryStatuses.some(batch => ['urgent', 'warning', 'today'].indexOf(batch.expiryStatus.status) >= 0)
        )
      } else if (this.data.expiryFilter === 'expired') {
        items = items.filter(item =>
          item.batchExpiryStatuses.some(batch => batch.expiryStatus.status === 'expired')
        )
      }

      items = sortItems(items)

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

  onSearchInput: function (e) {
    this.setData({ keyword: e.detail.value })
  },

  onSearch: function () {
    this.loadItems()
  },

  onAddItem: function () {
    wx.navigateTo({ url: '/pages/item/add' })
  },

  onItemTap: function (e) {
    if (this.data.batchMode) {
      this.onToggleSelect(e)
    } else {
      const id = e.currentTarget.dataset.id
      wx.navigateTo({ url: `/pages/item/edit?id=${id}` })
    }
  },

  onToggleFilter: function () {
    this.setData({ showFilter: !this.data.showFilter })
  },

  onToggleView: function () {
    const newMode = this.data.viewMode === 'card' ? 'list' : 'card'
    this.setData({ viewMode: newMode })
    wx.setStorageSync('viewMode', newMode)
  },

  onToggleFilterOption: function (e) {
    toggleFilterOption(this, e, this.loadItems)
  },

  onClearFilter: function () {
    clearFilter(this, this.loadItems)
  },

  onApplyFilter: function () {
    this.setData({ showFilter: false })
  },

  onToggleBatchMode: function () {
    toggleBatchMode(this, this.loadItems)
  },

  onToggleSelect: function (e) {
    toggleSelect(this, e, 'items')
  },

  onSelectAll: function () {
    selectAll(this, 'items')
  },

  onBatchUpdateOwner: async function () {
    if (this.data.selectedIds.length === 0) {
      showToast('请选择要修改的物品')
      return
    }
    try {
      const users = await userApi.getAll()
      const names = users.map(u => u.nickName)
      wx.showActionSheet({
        itemList: ['归属人', '标签', '备注'],
        success: (sheetRes) => {
          const fields = ['归属人', '标签', '备注']
          const field = fields[sheetRes.tapIndex]
          if (field === '归属人') {
            wx.showActionSheet({
              itemList: names,
              success: async (nameRes) => {
                const idx = nameRes.tapIndex
                const newName = names[idx]
                const newOwnerId = users[idx] ? (users[idx].openid || users[idx]._id) : ''
                const confirmed = await showModal('批量修改归属', `确定将选中的 ${this.data.selectedIds.length} 件物品归属改为"${newName}"吗？`)
                if (!confirmed) return
                for (const id of this.data.selectedIds) {
                  await itemApi.update(id, { owner_name: newName, owner_id: newOwnerId })
                }
                showToast(`已更新 ${this.data.selectedIds.length} 件物品归属`)
                this.setData({ batchMode: false, selectedIds: [] })
                this.loadItems()
              }
            })
          } else if (field === '标签') {
            wx.showModal({
              title: '批量修改标签',
              editable: true,
              placeholderText: '输入新标签（多个用逗号分隔）',
              success: async (tagRes) => {
                if (!tagRes.confirm) return
                const tags = (tagRes.content || '').split(/[,，]/).map(t => t.trim()).filter(t => t)
                const confirmed = await showModal('批量修改标签', `确定将选中的 ${this.data.selectedIds.length} 件物品标签改为"${tags.join('、')}"吗？`)
                if (!confirmed) return
                for (const id of this.data.selectedIds) {
                  await itemApi.update(id, { tags })
                }
                showToast(`已更新 ${this.data.selectedIds.length} 件物品标签`)
                this.setData({ batchMode: false, selectedIds: [] })
                this.loadItems()
              }
            })
          } else if (field === '备注') {
            wx.showModal({
              title: '批量修改备注',
              editable: true,
              placeholderText: '输入新备注',
              success: async (noteRes) => {
                if (!noteRes.confirm) return
                const remark = noteRes.content || ''
                const confirmed = await showModal('批量修改备注', `确定将选中的 ${this.data.selectedIds.length} 件物品备注改为"${remark}"吗？`)
                if (!confirmed) return
                for (const id of this.data.selectedIds) {
                  await itemApi.update(id, { remark })
                }
                showToast(`已更新 ${this.data.selectedIds.length} 件物品备注`)
                this.setData({ batchMode: false, selectedIds: [] })
                this.loadItems()
              }
            })
          }
        }
      })
    } catch (e) {
      console.error('批量修改失败', e)
      showToast('操作失败')
    }
  },

  onBatchArchive: async function () {
    if (this.data.selectedIds.length === 0) {
      showToast('请选择要归档的物品')
      return
    }
    const confirmed = await showModal('批量归档', `确定要归档选中的 ${this.data.selectedIds.length} 件物品吗？`)
    if (!confirmed) return

    try {
      for (const id of this.data.selectedIds) {
        await itemApi.archive(id)
      }
      showToast(`已归档 ${this.data.selectedIds.length} 件物品`)
      this.setData({ batchMode: false, selectedIds: [] })
      this.loadItems()
    } catch (e) {
      console.error('批量归档失败', e)
      showToast('归档失败')
      this.loadItems()
    }
  },

  onBatchDelete: async function () {
    if (this.data.selectedIds.length === 0) {
      showToast('请选择要删除的物品')
      return
    }
    const confirmed = await showModal('批量删除', `确定要删除选中的 ${this.data.selectedIds.length} 件物品吗？此操作不可恢复。`)
    if (!confirmed) return

    try {
      for (const id of this.data.selectedIds) {
        await itemApi.delete(id)
      }
      showToast(`已删除 ${this.data.selectedIds.length} 件物品`)
      this.setData({ batchMode: false, selectedIds: [] })
      this.loadItems()
    } catch (e) {
      console.error('批量删除失败', e)
      showToast('删除失败')
      this.loadItems()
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
    if (id === 'unknown') return
    if (this._updating[id]) return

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
    let targetLocalIndex = batches.findIndex(b => b.expiryDate === targetExpiry && (parseInt(b.quantity) || 0) > 0)
    if (targetLocalIndex === -1 && change > 0) {
      targetLocalIndex = batches.findIndex(b => b.expiryDate === targetExpiry)
    }
    if (targetLocalIndex === -1) {
      showToast('没有可用的批次')
      return
    }

    const newLocalBatches = batches.map((b, i) => i === targetLocalIndex ? { ...b, quantity: Math.max(0, (parseInt(b.quantity) || 0) + change) } : b)
    const remainingTotalLocal = newLocalBatches.reduce((s, b) => s + (parseInt(b.quantity) || 0), 0)
    itemCopy.batchExpiryStatuses = newLocalBatches
    itemCopy.totalQuantity = remainingTotalLocal
    itemsCopy[idx] = itemCopy
    this.setData({ items: itemsCopy })

    try {
      this._updating[id] = true
      const item = await itemApi.getById(id)
      const serverBatches = item.batches || []
      const sortedServer = [...serverBatches].sort((a, b) => {
        if (!a.expiryDate) return 1
        if (!b.expiryDate) return -1
        return new Date(a.expiryDate) - new Date(b.expiryDate)
      })
      const targetServerIndex = serverBatches.findIndex(b => b.expiryDate === sortedServer[0].expiryDate && (parseInt(b.quantity) || 0) > 0)
      if (targetServerIndex === -1 && change > 0) {
        const idx = serverBatches.findIndex(b => b.expiryDate === sortedServer[0].expiryDate)
        if (idx >= 0) {
          const newQuantity = change
          await itemApi.updateBatchQuantity(id, idx, newQuantity)
          this.loadItems()
          return
        }
      }
      if (targetServerIndex === -1) {
        showToast('没有可用的批次')
        this.loadItems()
        return
      }
      const newQuantity = Math.max(0, (serverBatches[targetServerIndex].quantity || 0) + change)
      await itemApi.updateBatchQuantity(id, targetServerIndex, newQuantity)
      const updatedBatches = [...serverBatches]
      updatedBatches[targetServerIndex] = { ...updatedBatches[targetServerIndex], quantity: newQuantity }
      const remainingTotal = updatedBatches.reduce((sum, b) => sum + (parseInt(b.quantity) || 0), 0)
      if (remainingTotal === 0) {
        // 尊重设置：autoArchiveEmpty 关闭时不自动归档（默认开启）
        let autoArchiveEmpty = true
        try {
          const settings = await settingsApi.get()
          if (settings && settings.autoArchiveEmpty === false) autoArchiveEmpty = false
        } catch (err) { /* 设置读取失败时按默认开启处理 */ }
        if (autoArchiveEmpty) {
          await itemApi.archive(id)
          showToast('数量为0，物品已移至归档')
        } else {
          showToast('数量已为0')
        }
        this.loadItems()
        return
      }
      showToast('数量更新成功')
      this.loadItems()
    } catch (err) {
      console.error('更新数量失败', err)
      showToast('更新失败，已恢复显示')
      this.loadItems()
    } finally {
      this._updating[id] = false
    }
  },

  onCopyItem: async function (e) {
    try { if (e && typeof e.stopPropagation === 'function') e.stopPropagation() } catch (err) {}
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || (e && e.target && e.target.dataset) || {}
    const id = ds.id || ds._id
    if (!id) return
    try {
      const item = await itemApi.getById(id)
      if (!item) { showToast('物品不存在'); return }
      const copyItem = {
        ...item,
        batches: pickBatchForCopy(item.batches)
      }
      const copyKey = `item_copy_${id}_${Date.now()}`
      try { wx.setStorageSync(copyKey, copyItem) } catch (err) {}
      wx.navigateTo({ url: `/pages/item/add?copyKey=${copyKey}` })
    } catch (err) {
      console.error('复制物品失败', err)
      showToast('复制失败')
    }
  },

  onViewExpiring: function () {
    this.setData({ expiryFilter: this.data.expiryFilter === 'expiring' ? '' : 'expiring' })
    this.loadItems()
  },

  onViewExpired: function () {
    this.setData({ expiryFilter: this.data.expiryFilter === 'expired' ? '' : 'expired' })
    this.loadItems()
  },

  getCategoryInfo: function (categoryId) {
    return getCategoryInfo(categoryId)
  },

  formatDate: function (date) { return formatDate(date) }
})
