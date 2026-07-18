App({
  onLaunch: function () {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力')
    } else {
      wx.cloud.init({
        env: wx.cloud.DYNAMIC_CURRENT_ENV,
        traceUser: true
      })
    }

    this.globalData = {
      userInfo: null,
      currentSpaceId: null,
      currentSpaceName: '全部空间',
      categories: [
        { id: 'food', name: '食品', icon: '🍎' },
        { id: 'cosmetic', name: '化妆品', icon: '💄' },
        { id: 'medicine', name: '药品', icon: '💊' },
        { id: 'daily', name: '日用品', icon: '🧴' },
        { id: 'other', name: '其他', icon: '📦' }
      ],
      reminderLevels: [
        { level: 50, label: '50%', color: '#FFC107' },
        { level: 25, label: '25%', color: '#FF9800' },
        { level: 10, label: '10%', color: '#F44336' },
        { level: 5, label: '5%', color: '#9C27B0' }
      ]
    }

    this.loadCurrentSpace()
  },

  loadCurrentSpace: function () {
    try {
      const spaceId = wx.getStorageSync('currentSpaceId')
      const spaceName = wx.getStorageSync('currentSpaceName')
      if (spaceId) {
        this.globalData.currentSpaceId = spaceId
        this.globalData.currentSpaceName = spaceName
      }
    } catch (e) {
      console.error('读取当前空间失败', e)
    }
  },

  setCurrentSpace: function (spaceId, spaceName) {
    this.globalData.currentSpaceId = spaceId
    this.globalData.currentSpaceName = spaceName
    try {
      wx.setStorageSync('currentSpaceId', spaceId)
      wx.setStorageSync('currentSpaceName', spaceName)
    } catch (e) {
      console.error('保存当前空间失败', e)
    }
  },

  getCategoryById: function (categoryId) {
    return this.globalData.categories.find(c => c.id === categoryId) || this.globalData.categories[4]
  },

  globalData: {}
})