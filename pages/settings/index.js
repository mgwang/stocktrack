const { settingsApi, itemApi, archiveApi, userApi, ownerApi } = require('../../utils/db')
const { formatDate, showToast, showModal, calculateTotalQuantity, calculateTotalValue } = require('../../utils/helpers')

Page({
  data: {
    settings: {
      autoArchiveExpired: true,
      autoArchiveEmpty: true
    },
    userInfo: null,
    bound: false,
    loginOpenid: '',
    showBindSheet: false,
    tempAvatarUrl: '',
    tempNickName: '',
    oldCloudNickName: ''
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

  // 绑定入口：点击「绑定微信」时先主动弹出隐私授权（wx.requirePrivacyAuthorize），
  // 用户同意后再走 login 云函数确立身份（openid），头像昵称由用户在弹窗内通过官方推荐组件选择：
  // button open-type="chooseAvatar" 选微信头像 + input type="nickname" 填微信昵称
  // （wx.getUserProfile 已被微信回收，只会返回灰色默认头像和「微信用户」，不再使用）
  onShowBindSheet: async function () {
    // 第一步：弹出隐私协议授权。已同意过则直接通过，不会再弹，后面选头像时也不再重复弹
    const agreed = await new Promise((resolve) => {
      if (!wx.requirePrivacyAuthorize) return resolve(true)
      wx.requirePrivacyAuthorize({
        success: () => resolve(true),
        fail: () => resolve(false)
      })
    })
    if (!agreed) {
      showToast('需同意隐私协议后才能绑定微信')
      return
    }

    try {
      wx.showLoading({ title: '微信授权中...', mask: true })
      const loginRes = await wx.cloud.callFunction({ name: 'login' })
      wx.hideLoading()
      const openid = loginRes && loginRes.result && loginRes.result.openid
      if (!openid) {
        showToast('微信授权失败，请重试')
        return
      }
      const localUser = this.data.userInfo || {}
      const state = {
        loginOpenid: openid,
        showBindSheet: true,
        // 始终不预填头像——显示绿圈昵称首字，由用户点击 chooseAvatar 自行选择
        tempAvatarUrl: '',
        tempNickName: localUser.nickName || '',
        oldCloudNickName: ''
      }

      // 只从云端取昵称用于预填（绿圈首字 + 输入框），不取头像
      try {
        const cloudUser = await userApi.get()
        if (cloudUser && openid && cloudUser.openid === openid) {
          state.oldCloudNickName = cloudUser.nickName || ''
          if (!state.tempNickName && cloudUser.nickName) state.tempNickName = cloudUser.nickName
        }
      } catch (cloudErr) {
        console.log('未读取到云端用户资料，使用本地数据', cloudErr)
      }

      this.setData(state)
    } catch (e) {
      wx.hideLoading()
      console.error('微信授权登录失败', e)
      showToast('微信授权失败，请重试')
    }
  },

  onChooseAvatar: function (e) {
    const avatarUrl = e.detail.avatarUrl
    if (avatarUrl) {
      this.setData({ tempAvatarUrl: avatarUrl })
    }
  },

  onTempNicknameInput: function (e) {
    this.setData({ tempNickName: e.detail.value })
  },

  onCancelBind: function () {
    this.setData({ showBindSheet: false, tempAvatarUrl: '', tempNickName: '', oldCloudNickName: '' })
  },

  onConfirmBind: async function () {
    const { tempAvatarUrl, tempNickName, loginOpenid, oldCloudNickName } = this.data
    if (!loginOpenid) {
      showToast('请先完成微信授权')
      return
    }
    if (!tempNickName) {
      showToast('请输入昵称')
      return
    }

    // 昵称查重：不允许与已有成员同名，否则改昵称时会把该成员名下物品的 owner_name 一起改掉
    try {
      const existing = await userApi.getByName(tempNickName)
      if (existing) {
        const currentUser = await userApi.get()
        if (!currentUser || existing._id !== currentUser._id) {
          showToast('该昵称已被其他成员使用')
          return
        }
      }
    } catch (e) { /* 查重失败不阻塞流程 */ }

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

      // 昵称变更时按 owner_id（当前用户 openid）同步 items + archives 的 owner_name
      // 不再用字符串匹配——owner_id 是稳定唯一标识，不会串号
      if (oldCloudNickName && oldCloudNickName !== tempNickName) {
        try {
          await ownerApi.rename(loginOpenid, tempNickName)
        } catch (syncErr) {
          console.error('同步归属用户名失败', syncErr)
        }
      }

      this.setData({ userInfo, bound: true, showBindSheet: false, tempAvatarUrl: '', tempNickName: '', oldCloudNickName: '' })
      wx.setStorageSync('wechatBound', true)
      showToast('登录成功')
    } catch (e) {
      console.error('绑定失败', e)
      showToast('绑定失败，请重试')
    }
  },

  onEditNickname: function () {
    const current = this.data.userInfo || {}
    const oldName = current.nickName || ''
    wx.showModal({
      title: '修改昵称',
      editable: true,
      content: oldName,
      placeholderText: '请输入新昵称',
      success: async (res) => {
        if (!res.confirm || !res.content) return
        const newName = res.content.trim()
        if (!newName || newName === oldName) return

        // 昵称查重：不允许与已有成员同名，否则改昵称时会把该成员名下物品的 owner_name 一起改掉
        try {
          const existing = await userApi.getByName(newName)
          if (existing) {
            const currentUser = await userApi.get()
            if (!currentUser || existing._id !== currentUser._id) {
              showToast('该昵称已被其他成员使用')
              return
            }
          }
        } catch (e) { /* 查重失败不阻塞流程 */ }

        const userInfo = { ...current, nickName: newName }
        this.setData({ userInfo })
        wx.setStorageSync('userInfo', userInfo)

        // 同步云端：无论是否绑定微信，只要云端存在当前 openid 的用户记录，
        // 就更新昵称并按 owner_id 同步 items/archives 的归属名
        // （_openid 是数据库权限标识，owner_id 是归属标识，两者是不同概念）
        try {
          const currentUser = await userApi.get()
          if (currentUser && currentUser.openid) {
            await userApi.set({ nickName: newName, avatarUrl: userInfo.avatarUrl || '' })
            const synced = await ownerApi.rename(currentUser.openid, newName)
            showToast(synced > 0 ? '昵称已更新，归属信息已同步' : '昵称已更新')
          } else {
            // 云端还没有当前用户的记录（全新设备未绑定过），仅更新本地
            showToast('昵称已更新')
          }
        } catch (err) {
          console.error('更新昵称到云端失败', err)
          showToast('昵称已更新，部分记录同步失败')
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
