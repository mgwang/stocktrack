const { archiveApi } = require('../../utils/db')
const { formatDateTime, getCategoryInfo, showToast, showModal, calculateTotalQuantity, getItemExpiryStatus } = require('../../utils/helpers')

Page({
  data: {
    archives: [],
    keyword: '',
    filterType: '',
    batchMode: false,
    selectedIds: []
  },

  onLoad: function () {
    this.loadArchives()
  },

  onShow: function () {
    this.loadArchives()
  },

  loadArchives: async function () {
    try {
      let archives = await archiveApi.getAll()
      
      archives = archives.map(archive => {
        const totalQuantity = calculateTotalQuantity(archive.batches)
        const expiryStatus = getItemExpiryStatus(archive.batches)
        return {
          ...archive,
          totalQuantity,
          expiryStatus,
          selected: false
        }
      })

      if (this.data.keyword) {
        archives = archives.filter(archive => 
          archive.name && archive.name.toLowerCase().includes(this.data.keyword.toLowerCase())
        )
      }

      if (this.data.filterType === 'expired') {
        archives = archives.filter(archive => 
          archive.expiryStatus.status === 'expired'
        )
      } else if (this.data.filterType === 'empty') {
        archives = archives.filter(archive => (archive.totalQuantity || 0) <= 0)
      }

      this.setData({ archives })
    } catch (e) {
      console.error('加载归档失败', e)
    }
  },

  onSearchInput: function (e) {
    this.setData({ keyword: e.detail.value })
  },

  onSearch: function () {
    this.loadArchives()
  },

  onFilterType: function (type) {
    this.setData({ filterType: type })
    this.loadArchives()
  },

  onArchiveTap: function (e) {
    const id = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) || null
    if (this.data.batchMode) {
      this.onToggleSelect(e)
    }
  },

  onToggleSelect: function (e) {
    try { if (e && typeof e.stopPropagation === 'function') e.stopPropagation() } catch (err) {}
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || (e && e.target && e.target.dataset) || (typeof e === 'string' ? { id: e } : (e && e.id ? { id: e.id } : {}))
    const id = ds.id || ds._id
    const archives = this.data.archives.map(archive => {
      if (archive._id === id) {
        return { ...archive, selected: !archive.selected }
      }
      return archive
    })
    const selectedIds = archives.filter(archive => archive.selected).map(archive => archive._id)
    this.setData({ archives, selectedIds })
  },

  onBatchMode: function () {
    const archives = this.data.archives.map(archive => ({ ...archive, selected: false }))
    this.setData({
      batchMode: !this.data.batchMode,
      archives,
      selectedIds: []
    })
  },

  onRestore: async function (e) {
    try { if (e && typeof e.stopPropagation === 'function') e.stopPropagation() } catch (err) {}
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || (e && e.target && e.target.dataset) || (typeof e === 'string' ? { id: e } : (e && e.id ? { id: e.id } : {}))
    const id = ds.id || ds._id
    // fetch archive data and open add page without confirmation
    try {
      const archive = await archiveApi.getById(id)
      if (!archive) {
        showToast('归档记录不存在')
        return
      }

      // prepare copy data: clear purchaseDate for batches and clear spaceId
      const copyItem = {
        ...archive,
        spaceId: '',
        batches: (archive.batches || []).map(batch => ({ ...batch, purchaseDate: null }))
      }

      // include archive id so add page can delete it after successful submit
      copyItem._archiveId = id

      // store copy data in storage to avoid URL length limits
      const copyKey = `archive_copy_${id}`
      try {
        wx.setStorageSync(copyKey, copyItem)
      } catch (err) {
        console.error('保存复制数据到 storage 失败', err)
      }
      wx.navigateTo({ url: `/pages/item/add?copyKey=${copyKey}` })
      showToast('正在打开新建页面')
      this.loadArchives()
    } catch (err) {
      console.error('重新导入处理失败', err)
      showToast('重新导入失败')
    }
  },

  onDelete: async function (e) {
    try { if (e && typeof e.stopPropagation === 'function') e.stopPropagation() } catch (err) {}
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || (e && e.target && e.target.dataset) || (typeof e === 'string' ? { id: e } : (e && e.id ? { id: e.id } : {}))
    const id = ds.id || ds._id
    
    const confirmed = await showModal('确认删除', '确定要删除此归档记录吗？此操作不可恢复。')
    if (!confirmed) return

    try {
      await archiveApi.delete(id)
      showToast('删除成功')
      this.loadArchives()
    } catch (e) {
      console.error('删除失败', e)
      showToast('删除失败')
    }
  },

  onBatchRestore: async function () {
    const confirmed = await showModal('确认批量重新导入', `确定要重新导入 ${this.data.selectedIds.length} 个物品吗？购买日期将被清空。`)
    if (!confirmed) return

    try {
      await archiveApi.batchRestore(this.data.selectedIds)
      showToast('批量重新导入成功')
      this.setData({ batchMode: false, selectedIds: [] })
      this.loadArchives()
    } catch (e) {
      console.error('批量重新导入失败', e)
      showToast('批量重新导入失败')
    }
  },

  onBatchDelete: async function () {
    const confirmed = await showModal('确认批量删除', `确定要删除 ${this.data.selectedIds.length} 条归档记录吗？此操作不可恢复。`)
    if (!confirmed) return

    try {
      await archiveApi.batchDelete(this.data.selectedIds)
      showToast('批量删除成功')
      this.setData({ batchMode: false, selectedIds: [] })
      this.loadArchives()
    } catch (e) {
      console.error('批量删除失败', e)
      showToast('批量删除失败')
    }
  },

  formatDateTime,
  getCategoryInfo
})