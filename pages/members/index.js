const { userApi, memberApi } = require('../../utils/db')
const { showToast } = require('../../utils/helpers')

Page({
  data: {
    members: []
  },

  onLoad: function () {
    this.loadMembers()
  },

  onShow: function () {
    this.loadMembers()
  },

  loadMembers: async function () {
    try {
      const res = await wx.cloud.database().collection('users').orderBy('createTime', 'desc').get()
      this.setData({ members: res.data })
    } catch (e) {
      console.error('加载成员列表失败', e)
    }
  },

  onAddMember: function () {
    wx.showModal({
      title: '添加成员',
      editable: true,
      placeholderText: '请输入成员名称',
      success: async (res) => {
        if (!res.confirm) return
        const name = (res.content || '').trim()
        if (!name) {
          showToast('名称不能为空')
          return
        }
        const existing = await userApi.getByName(name)
        if (existing) {
          showToast('该成员已存在')
          return
        }
        await userApi.addMember(name)
        showToast('添加成功')
        this.loadMembers()
      }
    })
  },

  onEditMember: function (e) {
    const { id, name } = e.currentTarget.dataset
    wx.showModal({
      title: '修改成员名称',
      editable: true,
      placeholderText: '请输入新名称',
      content: name,
      success: async (res) => {
        if (!res.confirm) return
        const newName = (res.content || '').trim()
        if (!newName) {
          showToast('名称不能为空')
          return
        }
        if (newName === name) return
        const existing = await userApi.getByName(newName)
        if (existing) {
          showToast('该名称已存在')
          return
        }
        await wx.cloud.database().collection('users').doc(id).update({ data: { nickName: newName } })
        const itemCount = await memberApi.countByName(name)
        if (itemCount > 0) {
          await memberApi.updateItemsOwnerName(name, newName)
        }
        showToast(`已更新成员名称，已同步 ${itemCount} 件物品`)
        this.loadMembers()
      }
    })
  },

  onDeleteMember: function (e) {
    const { id, name } = e.currentTarget.dataset
    memberApi.countByName(name).then(count => {
      const content = count > 0
        ? `"${name}" 名下共有 ${count} 件物品，删除后这些物品将变为无归属用户状态，确定移除吗？`
        : `确定要移除"${name}"吗？`
      wx.showModal({
        title: '确认删除',
        content,
        confirmText: count > 0 ? '确认移除' : '移除',
        confirmColor: '#f44336',
        success: async (res) => {
          if (!res.confirm) return
          if (count > 0) {
            await memberApi.clearItemsOwnerName(name)
          }
          await wx.cloud.database().collection('users').doc(id).remove()
          showToast('已移除')
          this.loadMembers()
        }
      })
    })
  }
})
