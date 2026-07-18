const { spaceApi, itemApi } = require('../../utils/db')
const { showToast, showModal } = require('../../utils/helpers')

Page({
  data: {
    spaces: [],
    currentSpaceId: null,
    keyword: '',
    stats: {
      total: 0,
      items: 0
    }
  },

  onLoad: function () {
    this.loadSpaces()
  },

  onShow: function () {
    this.loadSpaces()
  },

  loadSpaces: async function () {
    try {
      const app = getApp()
      let spaces = await spaceApi.getAll()
      
      const itemCounts = {}
      for (const space of spaces) {
        const items = await itemApi.getBySpace(space._id)
        itemCounts[space._id] = items.length
      }

      const parentMap = {}
      spaces.forEach(space => {
        parentMap[space._id] = space
      })

      const childCounts = {}
      spaces.forEach(space => {
        const parentId = space.parentId || ''
        childCounts[parentId] = (childCounts[parentId] || 0) + 1
      })

      spaces = spaces.map(space => ({
        ...space,
        parentName: space.parentId && parentMap[space.parentId] ? parentMap[space.parentId].name : '',
        itemCount: itemCounts[space._id] || 0,
        childCount: childCounts[space._id] || 0
      }))

      if (this.data.keyword) {
        spaces = spaces.filter(space => 
          space.name && space.name.toLowerCase().includes(this.data.keyword.toLowerCase())
        )
      }

      const totalItems = Object.values(itemCounts).reduce((sum, count) => sum + count, 0)

      this.setData({
        spaces,
        currentSpaceId: app.globalData.currentSpaceId,
        stats: {
          total: spaces.length,
          items: totalItems
        }
      })
    } catch (e) {
      console.error('加载空间失败', e)
    }
  },

  onSearchInput: function (e) {
    this.setData({ keyword: e.detail.value })
  },

  onSearch: function () {
    this.loadSpaces()
  },

  onSpaceTap: async function (e) {
    const id = e.currentTarget.dataset.id
    const space = this.data.spaces.find(s => s._id === id)
    
    const app = getApp()
    app.setCurrentSpace(id, space.name)
    
    this.setData({ currentSpaceId: id })
    showToast(`已切换到「${space.name}」`)
    
    setTimeout(() => {
      wx.navigateBack()
    }, 1000)
  },

  onAddSpace: function () {
    wx.navigateTo({ url: '/pages/space/add' })
  },

  onAddChild: function (e) {
    const parentId = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/space/add?parentId=${parentId}` })
  },

  onEditSpace: function (e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/space/add?id=${id}` })
  },

  onDeleteSpace: async function (e) {
    const id = e.currentTarget.dataset.id
    const space = this.data.spaces.find(s => s._id === id)
    
    if (space.childCount > 0) {
      showToast('请先删除子空间')
      return
    }

    const confirmed = await showModal('确认删除', `确定要删除「${space.name}」吗？此操作会同时删除该空间下的所有物品。`)
    if (!confirmed) return

    try {
      await spaceApi.deleteWithChildren(id)
      
      const items = await itemApi.getBySpace(id)
      for (const item of items) {
        await itemApi.delete(item._id)
      }
      
      showToast('删除成功')
      this.loadSpaces()
    } catch (e) {
      console.error('删除空间失败', e)
      showToast('删除失败')
    }
  }
})