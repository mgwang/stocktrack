const { archiveApi, itemApi, userApi } = require('../../utils/db')
const { formatDate, getCategoryInfo, showToast, showModal, calculateTotalQuantity, getItemExpiryStatus } = require('../../utils/helpers')
const { prepareBatchForCopy, pickBatchForCopy } = require('../../utils/itemForm')
const { buildFilterOptions, applyFilters, toggleFilterOption, updateFilterCount, clearFilter, toggleBatchMode, toggleSelect, selectAll } = require('../../utils/listHelper')

Page({
  data: {
    archives: [],
    keyword: '',
    showFilter: false,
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
    activeFilterCount: 0
  },

  onLoad: function () {
    const userInfo = wx.getStorageSync('userInfo') || {}
    this.setData({ currentUserAvatar: userInfo.avatarUrl || '', currentUserName: userInfo.nickName || '' })
    this.loadArchives()
  },

  onShow: function () {
    const userInfo = wx.getStorageSync('userInfo') || {}
    if (userInfo.avatarUrl !== this.data.currentUserAvatar || userInfo.nickName !== this.data.currentUserName) {
      this.setData({ currentUserAvatar: userInfo.avatarUrl || '', currentUserName: userInfo.nickName || '' })
    }
    this.loadArchives()
  },

  loadArchives: async function () {
    try {
      let archives = await archiveApi.getAll()
      
      this.setData({ filterOptions: buildFilterOptions(this, archives) })

      archives = archives.map(archive => {
        const totalQuantity = calculateTotalQuantity(archive.batches)
        const expiryStatus = getItemExpiryStatus(archive.batches)
        return {
          ...archive,
          totalQuantity,
          expiryStatus
        }
      })

      archives = applyFilters(this, archives)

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

  onToggleFilter: function () {
    this.setData({ showFilter: !this.data.showFilter })
  },

  onToggleFilterOption: function (e) {
    toggleFilterOption(this, e, this.loadArchives)
  },

  onClearFilter: function () {
    clearFilter(this, this.loadArchives)
  },

  onApplyFilter: function () {
    this.setData({ showFilter: false })
  },

  onToggleBatchMode: function () {
    toggleBatchMode(this, this.loadArchives)
  },

  onToggleSelect: function (e) {
    toggleSelect(this, e, 'archives')
  },

  onSelectAll: function () {
    selectAll(this, 'archives')
  },

  onArchiveTap: function (e) {
    if (this.data.batchMode) {
      this.onToggleSelect(e)
    }
  },

  onRestore: async function (e) {
    try { if (e && typeof e.stopPropagation === 'function') e.stopPropagation() } catch (err) {}
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || (e && e.target && e.target.dataset) || {}
    const id = ds.id || ds._id
    try {
      const archive = await archiveApi.getById(id)
      if (!archive) {
        showToast('归档记录不存在')
        return
      }

      const copyItem = {
        ...archive,
        batches: pickBatchForCopy(archive.batches).map(prepared => {
          const qty = parseInt(prepared.quantity) || 0
          return { ...prepared, quantity: qty > 0 ? qty : 1 }
        })
      }

      copyItem._archiveId = id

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
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || (e && e.target && e.target.dataset) || {}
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
                const newName = names[nameRes.tapIndex]
                // owner_id 规则与主页批量改归属一致：登录用户用 openid，成员用 _id
                const user = users[nameRes.tapIndex]
                const newOwnerId = user ? (user.openid || user._id) : ''
                const confirmed = await showModal('批量修改归属', `确定将选中的 ${this.data.selectedIds.length} 件物品归属改为"${newName}"吗？`)
                if (!confirmed) return
                for (const id of this.data.selectedIds) {
                  await archiveApi.update(id, { owner_name: newName, owner_id: newOwnerId })
                }
                showToast(`已更新 ${this.data.selectedIds.length} 件物品归属`)
                this.setData({ batchMode: false, selectedIds: [] })
                this.loadArchives()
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
                  await archiveApi.update(id, { tags })
                }
                showToast(`已更新 ${this.data.selectedIds.length} 件物品标签`)
                this.setData({ batchMode: false, selectedIds: [] })
                this.loadArchives()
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
                  await archiveApi.update(id, { remark })
                }
                showToast(`已更新 ${this.data.selectedIds.length} 件物品备注`)
                this.setData({ batchMode: false, selectedIds: [] })
                this.loadArchives()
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

  onBatchRestore: async function () {
    if (this.data.selectedIds.length === 0) {
      showToast('请选择要重新导入的物品')
      return
    }
    const confirmed = await showModal('批量重新导入', `确定要重新导入 ${this.data.selectedIds.length} 个物品吗？购买日期将被清空。`)
    if (!confirmed) return

    try {
      for (const id of this.data.selectedIds) {
        const archive = await archiveApi.getById(id)
        if (!archive) continue

        const copyItem = {
          ...archive,
          batches: pickBatchForCopy(archive.batches)
        }

        delete copyItem._id
        delete copyItem.createTime
        delete copyItem.archiveTime
        copyItem.archived = false
        // remove reserved fields that cause invalid param errors (e.g. _openid)
        if (copyItem._openid) delete copyItem._openid

        await itemApi.add(copyItem)
        await archiveApi.delete(id)
      }
      showToast(`已重新导入 ${this.data.selectedIds.length} 个物品`)
      this.setData({ batchMode: false, selectedIds: [] })
      this.loadArchives()
    } catch (e) {
      console.error('批量重新导入失败', e)
      showToast('重新导入失败')
      this.loadArchives()
    }
  },

  onBatchDelete: async function () {
    if (this.data.selectedIds.length === 0) {
      showToast('请选择要删除的物品')
      return
    }
    const confirmed = await showModal('批量删除', `确定要删除 ${this.data.selectedIds.length} 条归档记录吗？此操作不可恢复。`)
    if (!confirmed) return

    try {
      for (const id of this.data.selectedIds) {
        await archiveApi.delete(id)
      }
      showToast(`已删除 ${this.data.selectedIds.length} 条记录`)
      this.setData({ batchMode: false, selectedIds: [] })
      this.loadArchives()
    } catch (e) {
      console.error('批量删除失败', e)
      showToast('删除失败')
      this.loadArchives()
    }
  },

  formatDate,
  getCategoryInfo
})
