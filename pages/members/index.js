const { userApi, ownerApi } = require('../../utils/db')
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
      const members = await userApi.getAll()
      this.setData({ members })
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
        // 更新 users 集合中的昵称
        await userApi.updateById(id, { nickName: newName })
        // 按 owner_id（成员的 _id）同步 items + archives 的 owner_name——统一走 ownerApi，与设置页改昵称口径一致
        await ownerApi.rename(id, newName)
        showToast('已更新成员名称，归属信息已同步')
        this.loadMembers()
      }
    })
  },

  onDeleteMember: function (e) {
    const { id, name } = e.currentTarget.dataset
    // 先统计名下记录数用于确认弹窗（危险操作需告知影响范围）
    ownerApi.count(id).then(({ items: itemCount, archives: archiveCount }) => {
      const total = itemCount + archiveCount
      const content = total > 0
        ? `"${name}" 名下共有 ${total} 条记录（物品 ${itemCount} + 归档 ${archiveCount}），删除后将变为无归属状态，确定移除吗？`
        : `确定要移除"${name}"吗？`
      wx.showModal({
        title: '确认删除',
        content,
        confirmText: total > 0 ? '确认移除' : '移除',
        confirmColor: '#f44336',
        success: async (res) => {
          if (!res.confirm) return
          // 清空 items + archives 的归属，再移除成员记录——统一走 ownerApi，与改名同步口径一致
          await ownerApi.clear(id)
          await userApi.removeById(id)
          showToast('已移除')
          this.loadMembers()
        }
      })
    })
  }
})
