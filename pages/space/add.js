const { spaceApi } = require('../../utils/db')
const { showToast, showModal } = require('../../utils/helpers')

Page({
  data: {
    isEdit: false,
    spaceId: null,
    form: {
      name: '空间1',
      icon: '',
      description: ''
    },
    parentId: '',
    parentIndex: -1,
    parentOptions: [],
    parentSpace: null,
    iconOptions: ['🏠', '🍳', '🛁', '👗', '💄', '💊', '📦', '📚', '🗄️', '🍎', '🥛', '🍷', '🧴', '🚿', '🧺', 'icon-custom']
  },

  onLoad: function (options) {
    if (options.id) {
      this.setData({ isEdit: true, spaceId: options.id })
      this.loadSpace(options.id)
    } else if (options.parentId) {
      this.setData({ parentId: options.parentId })
    }
    this.loadParentOptions()
  },

  loadSpace: async function (id) {
    try {
      const space = await spaceApi.getById(id)
      this.setData({
        form: {
          name: space.name || '',
          icon: space.icon || space.name.charAt(0),
          description: space.description || ''
        }
      })
      
      if (space.parentId) {
        const parentSpace = await spaceApi.getById(space.parentId)
        this.setData({ parentSpace })
      }
    } catch (e) {
      console.error('加载空间失败', e)
    }
  },

  loadParentOptions: async function () {
    try {
      const spaces = await spaceApi.getAll()
      // 过滤掉自己和自己的子空间，避免循环引用
      const excludeIds = new Set([this.data.spaceId])
      
      // 递归获取所有子空间ID
      const getAllChildIds = (parentId) => {
        spaces.forEach(space => {
          if (space.parentId === parentId) {
            excludeIds.add(space._id)
            getAllChildIds(space._id)
          }
        })
      }
      
      if (this.data.spaceId) {
        getAllChildIds(this.data.spaceId)
      }
      
      const options = spaces.filter(s => !excludeIds.has(s._id))
      this.setData({ parentOptions: options })
      
      if (this.data.parentId) {
        const index = options.findIndex(s => s._id === this.data.parentId)
        this.setData({ parentIndex: index })
      }
    } catch (e) {
      console.error('加载上级空间失败', e)
    }
  },

  onInput: function (e) {
    const field = e.currentTarget.dataset.field
    const value = e.detail.value
    this.setData({
      [`form.${field}`]: value
    })
  },

  onIconSelect: function (e) {
    const icon = e.currentTarget.dataset.icon
    this.setData({
      'form.icon': icon
    })
  },

  onIconInput: function (e) {
    this.setData({
      'form.icon': e.detail.value
    })
  },

  onCustomIconTap: function () {
    // Focus is handled by the input field inside the cell
  },

  onParentChange: function (e) {
    const index = e.detail.value
    const option = this.data.parentOptions[index]
    this.setData({
      parentIndex: index,
      parentId: option._id
    })
  },

  validateForm: function () {
    if (!this.data.form.name.trim()) {
      showToast('请输入空间名称')
      return false
    }
    return true
  },

  onSubmit: async function () {
    if (!this.validateForm()) return

    try {
      const { isEdit, spaceId, form, parentId } = this.data
      
      const data = {
        name: form.name.trim(),
        icon: form.icon || '🏠',
        description: form.description || '',
        parentId: parentId || ''
      }

      if (isEdit) {
        await spaceApi.update(spaceId, data)
        showToast('更新成功')
      } else {
        await spaceApi.add(data)
        showToast('创建成功')
      }

      wx.navigateBack()
    } catch (e) {
      console.error('保存空间失败', e)
      showToast('保存失败: ' + (e.message || '未知错误'))
    }
  },

  onCancel: function () {
    wx.navigateBack()
  },

  onDelete: async function () {
    const confirmed = await showModal('确认删除', '确定要删除此空间吗？此操作会同时删除所有子空间和物品。')
    if (!confirmed) return

    try {
      await spaceApi.deleteWithChildren(this.data.spaceId)
      showToast('删除成功')
      wx.navigateBack()
    } catch (e) {
      console.error('删除空间失败', e)
      showToast('删除失败')
    }
  }
})