const { settingsApi, itemApi, archiveApi, userApi } = require('../../utils/db')
const { formatDate, showToast, showModal, calculateTotalQuantity, calculateTotalValue } = require('../../utils/helpers')

Page({
  data: {
    settings: {
      autoArchiveExpired: true,
      autoArchiveEmpty: true
    },
    userInfo: null,
    bound: false,
    showBindSheet: false,
    tempAvatarUrl: '',
    tempNickName: ''
  },

  onLoad: function () {
    this.loadUserInfo()
    this.loadSettings()
  },

  onShow: function () {
    this.loadUserInfo()
  },

  loadUserInfo: async function () {
    const userInfo = wx.getStorageSync('userInfo')
    const bound = wx.getStorageSync('wechatBound') || false
    this.setData({ userInfo, bound })
  },

  loadSettings: async function () {
    try {
      const saved = await settingsApi.get()
      if (saved) {
        const settings = { ...this.data.settings, ...saved }
        this.setData({ settings })
      }
    } catch (e) {
      console.error('加载设置失败', e)
    }
  },

  onAutoArchiveExpiredToggle: function (e) {
    const value = e.detail.value
    this.setData({ 'settings.autoArchiveExpired': value })
    this.saveSettings()
  },

  onAutoArchiveEmptyToggle: function (e) {
    const value = e.detail.value
    this.setData({ 'settings.autoArchiveEmpty': value })
    this.saveSettings()
  },

  onUnbind: function () {
    wx.showModal({
      title: '解除绑定',
      content: '解除后将恢复默认头像和昵称信息',
      confirmColor: '#f44336',
      success: async (res) => {
        if (!res.confirm) return
        const userInfo = wx.getStorageSync('userInfo') || {}
        const nicknameOnly = { nickName: userInfo.nickName || '' }
        wx.setStorageSync('userInfo', nicknameOnly)
        wx.removeStorageSync('wechatBound')
        this.setData({ userInfo: nicknameOnly, bound: false })
        showToast('已解除绑定')
      }
    })
  },

  onChooseAvatar: function (e) {
    const avatarUrl = e.detail.avatarUrl
    if (avatarUrl) {
      this.setData({ tempAvatarUrl: avatarUrl, showBindSheet: true })
    }
  },

  onTempNicknameInput: function (e) {
    this.setData({ tempNickName: e.detail.value })
  },

  onCancelBind: function () {
    this.setData({ showBindSheet: false, tempAvatarUrl: '', tempNickName: '' })
  },

  onConfirmBind: async function () {
    const { tempAvatarUrl, tempNickName } = this.data
    if (!tempNickName) {
      showToast('请输入昵称')
      return
    }

    try {
      let avatarFileID = ''
      if (tempAvatarUrl) {
        const uploadRes = await wx.cloud.uploadFile({
          cloudPath: `avatars/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`,
          filePath: tempAvatarUrl
        })
        avatarFileID = uploadRes.fileID
      }

      const userInfo = { nickName: tempNickName, avatarUrl: avatarFileID }
      wx.setStorageSync('userInfo', userInfo)
      await userApi.set({ nickName: tempNickName, avatarUrl: avatarFileID, role: 'owner' })

      this.setData({ userInfo, bound: true, showBindSheet: false, tempAvatarUrl: '', tempNickName: '' })
      wx.setStorageSync('wechatBound', true)
      showToast('绑定成功')
    } catch (e) {
      console.error('绑定失败', e)
      showToast('绑定失败，请重试')
    }
  },

  onEditNickname: function () {
    const oldName = this.data.userInfo?.nickName
    wx.showModal({
      title: '修改昵称',
      editable: true,
      placeholderText: '请输入新昵称',
      success: async (res) => {
        if (res.confirm && res.content) {
          const newName = res.content
          const userInfo = { ...this.data.userInfo, nickName: newName }
          this.setData({ userInfo })
          wx.setStorageSync('userInfo', userInfo)
          await userApi.set({ nickName: newName, avatarUrl: userInfo.avatarUrl || '' })
          showToast('昵称已更新')
        }
      }
    })
  },

  saveSettings: async function () {
    try {
      await settingsApi.set(this.data.settings)
    } catch (e) {
      console.error('保存设置失败', e)
    }
  },

  onExportData: async function () {
    try {
      const items = await itemApi.getAll()
      const archives = await archiveApi.getAll()

      const escapeCSV = (val) => {
        if (val === null || val === undefined) return ''
        const str = String(val)
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return '"' + str.replace(/"/g, '""') + '"'
        }
        return str
      }

      const headers = ['名称', '分类', '数量', '单位', '单价', '储存位置', '归属', '标签', '生产日期', '到期日', '购买日期', '有效期天数', '有效期月数', '备注', '归档时间']
      const rows = []

      items.forEach(item => {
        const totalQuantity = calculateTotalQuantity(item.batches)
        const batch = item.batches && item.batches[0] ? item.batches[0] : {}
        rows.push([
          escapeCSV(item.name),
          escapeCSV(item.category),
          totalQuantity,
          escapeCSV(item.unit),
          item.price || '',
          escapeCSV(item.location),
          escapeCSV(item.owner_name),
          escapeCSV((item.tags || []).join(' ')),
          formatDate(batch.productionDate),
          formatDate(batch.expiryDate),
          formatDate(batch.purchaseDate),
          batch.validDays || '',
          batch.validMonths || '',
          escapeCSV(item.remark),
          ''
        ].join(','))
      })

      archives.forEach(archive => {
        const totalQuantity = calculateTotalQuantity(archive.batches)
        const batch = archive.batches && archive.batches[0] ? archive.batches[0] : {}
        rows.push([
          escapeCSV(archive.name),
          escapeCSV(archive.category),
          totalQuantity,
          escapeCSV(archive.unit),
          archive.price || '',
          escapeCSV(archive.location),
          escapeCSV(archive.owner_name),
          escapeCSV((archive.tags || []).join(' ')),
          formatDate(batch.productionDate),
          formatDate(batch.expiryDate),
          formatDate(batch.purchaseDate),
          batch.validDays || '',
          batch.validMonths || '',
          escapeCSV(archive.remark),
          formatDate(archive.archiveTime)
        ].join(','))
      })

      const csv = '\uFEFF' + headers.join(',') + '\n' + rows.join('\n')
      const filePath = `${wx.env.USER_DATA_PATH}/stocktrack_backup.csv`

      wx.getFileSystemManager().writeFileSync(filePath, csv, 'utf8')

      wx.showModal({
        title: '导出成功',
        content: '数据已导出为 CSV 文件，是否通过微信分享？',
        confirmText: '分享',
        cancelText: '确定',
        success: (res) => {
          if (res.confirm) {
            wx.shareFileMessage({
              filePath: filePath,
              fileName: 'stocktrack_backup.csv',
              success: () => {},
              fail: () => {
                showToast('分享失败')
              }
            })
          }
        }
      })
    } catch (e) {
      console.error('导出数据失败', e)
      showToast('导出失败')
    }
  },

  onViewPrivacy: function () {
    wx.navigateTo({ url: '/pages/privacy/index' })
  },

  onViewReport: function () {
    wx.navigateTo({ url: '/pages/report/index' })
  },

  onViewMembers: function () {
    wx.navigateTo({ url: '/pages/members/index' })
  },

  onClearData: async function () {
    const confirmed = await showModal('确认清空', '确定要清空所有数据吗？此操作不可恢复，请先导出备份。')
    if (!confirmed) return

    try {
      const items = await itemApi.getAll()
      for (const item of items) {
        await itemApi.delete(item._id)
      }

      const archives = await archiveApi.getAll()
      for (const archive of archives) {
        await archiveApi.delete(archive._id)
      }

      const settings = await settingsApi.get()
      if (settings) {
        await settingsApi.set(settingsApi.getDefault())
      }

      showToast('已清空所有数据')
      this.loadSettings()
    } catch (e) {
      console.error('清空数据失败', e)
      showToast('清空失败')
    }
  }
})
