const { itemApi, spaceApi } = require('../../utils/db')
const { calculateRemainingPercentage, getExpiryStatus, getCategoryInfo, getItemExpiryStatus, analyzeBatchStats, getEarliestExpiryBatch } = require('../../utils/helpers')

Page({
  data: {
    summary: {
      total: 0,
      expiring: 0,
      expired: 0
    },
    categoryStats: [],
    expiryDistribution: [],
    spaceStats: [],
    expiringItems: []
  },

  onLoad: function () {
    this.loadData()
  },

  onShow: function () {
    this.loadData()
  },

  loadData: async function () {
    try {
      const items = await itemApi.getAll()
      
      const processedItems = items.map(item => {
        const expiryStatus = getItemExpiryStatus(item.batches)
        const earliestBatch = getEarliestExpiryBatch(item.batches)
        const remainingPercentage = earliestBatch?.productionDate && earliestBatch?.expiryDate
          ? calculateRemainingPercentage(earliestBatch.productionDate, earliestBatch.expiryDate)
          : null
        return {
          ...item,
          expiryStatus,
          remainingPercentage
        }
      })

      this.calculateSummary(processedItems)
      this.calculateCategoryStats(processedItems)
      this.calculateExpiryDistribution(processedItems)
      this.calculateSpaceStats(processedItems)
      this.getExpiringItems(processedItems)
    } catch (e) {
      console.error('加载统计数据失败', e)
    }
  },

  calculateSummary: function (items) {
    const total = items.length
    
    const expiring = items.filter(item => {
      return ['urgent', 'warning', 'today'].includes(item.expiryStatus.status)
    }).length
    
    const expired = items.filter(item => {
      return item.expiryStatus.status === 'expired'
    }).length

    this.setData({
      summary: { total, expiring, expired }
    })
  },

  calculateCategoryStats: function (items) {
    const categories = [
      { id: 'food', name: '食品', icon: '🍎', color: '#FF5722' },
      { id: 'cosmetic', name: '化妆品', icon: '💄', color: '#E91E63' },
      { id: 'medicine', name: '药品', icon: '💊', color: '#2196F3' },
      { id: 'daily', name: '日用品', icon: '🧴', color: '#00BCD4' },
      { id: 'other', name: '其他', icon: '📦', color: '#9E9E9E' }
    ]

    const stats = categories.map(cat => {
      const count = items.filter(item => item.category === cat.id).length
      const percentage = items.length > 0 ? Math.round((count / items.length) * 100) : 0
      return { ...cat, count, percentage }
    }).filter(cat => cat.count > 0)

    this.setData({ categoryStats: stats })
  },

  calculateExpiryDistribution: function (items) {
    const ranges = [
      { label: '已过期', range: 'expired', colorClass: 'danger' },
      { label: '0-7天', range: 'week', colorClass: 'danger' },
      { label: '8-30天', range: 'month', colorClass: 'warning' },
      { label: '31-90天', range: 'quarter', colorClass: 'warning' },
      { label: '90天以上', range: 'long', colorClass: 'success' },
      { label: '无有效期', range: 'none', colorClass: 'success' }
    ]

    const distribution = ranges.map(range => {
      let count = 0
      
      items.forEach(item => {
        const days = item.expiryStatus.days
        
        switch (range.range) {
          case 'expired':
            if (days !== null && days <= 0) count++
            break
          case 'week':
            if (days !== null && days > 0 && days <= 7) count++
            break
          case 'month':
            if (days !== null && days > 7 && days <= 30) count++
            break
          case 'quarter':
            if (days !== null && days > 30 && days <= 90) count++
            break
          case 'long':
            if (days !== null && days > 90) count++
            break
          case 'none':
            if (days === null) count++
            break
        }
      })
      
      const percentage = items.length > 0 ? Math.round((count / items.length) * 100) : 0
      return { ...range, count, percentage }
    })

    this.setData({ expiryDistribution: distribution })
  },

  calculateSpaceStats: async function (items) {
    const spaces = await spaceApi.getAll()
    
    const stats = spaces.map(space => {
      const count = items.filter(item => item.spaceId === space._id).length
      return { ...space, count }
    }).filter(space => space.count > 0)

    const total = stats.reduce((sum, s) => sum + s.count, 0)
    const statsWithPercentage = stats.map(s => ({
      ...s,
      percentage: total > 0 ? Math.round((s.count / total) * 100) : 0
    }))

    this.setData({ spaceStats: statsWithPercentage })
  },

  getExpiringItems: function (items) {
    const expiring = items
      .filter(item => {
        return item.expiryStatus.days !== null && item.expiryStatus.days >= 0 && item.expiryStatus.days <= 30
      })
      .sort((a, b) => {
        return a.expiryStatus.days - b.expiryStatus.days
      })
      .slice(0, 10)

    this.setData({ expiringItems: expiring })
  },

  onViewItem: function (e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/item/edit?id=${id}` })
  },

  getCategoryInfo,
  getExpiryStatus
})