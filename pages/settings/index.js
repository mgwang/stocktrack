const { settingsApi, itemApi, spaceApi, archiveApi } = require('../../utils/db')
const { showToast, showModal } = require('../../utils/helpers')

Page({
  data: {
    settings: {
      reminderEnabled: true,
      reminderLevel50: true,
      reminderLevel25: true,
      reminderLevel10: true,
      reminderLevel5: true,
      reminderFrequency: 'daily',
      reminderTime: '09:00',
      autoArchiveExpired: true,
      autoArchiveEmpty: true,
      customField1: '',
      customField2: '',
      customField3: ''
    },
    reminderLevels: [
      { level: 50, label: '50%', color: '#FFC107' },
      { level: 25, label: '25%', color: '#FF9800' },
      { level: 10, label: '10%', color: '#F44336' },
      { level: 5, label: '5%', color: '#9C27B0' }
    ],
    frequencyOptions: ['每天', '每周', '每月'],
    frequencyIndex: 0
  },

  onLoad: function () {
    this.loadSettings()
  },

  loadSettings: async function () {
    try {
      const saved = await settingsApi.get()
      if (saved) {
        const settings = { ...this.data.settings, ...saved }
        
        // 将 reminderFrequency 转换为索引
        const frequencyMap = {
          'daily': 0,
          'weekly': 1,
          'monthly': 2
        }
        const frequencyIndex = frequencyMap[settings.reminderFrequency] || 0
        
        this.setData({ settings, frequencyIndex })
      }
    } catch (e) {
      console.error('加载设置失败', e)
    }
  },

  onReminderToggle: function (e) {
    this.setData({
      'settings.reminderEnabled': e.detail.value
    })
  },

  onLevelToggle: function (e) {
    const level = e.currentTarget.dataset.level
    this.setData({
      [`settings.reminderLevel${level}`]: !this.data.settings[`reminderLevel${level}`]
    })
  },

  onFrequencyChange: function (e) {
    const index = e.detail.value
    const options = ['daily', 'weekly', 'monthly']
    this.setData({
      frequencyIndex: index,
      'settings.reminderFrequency': options[index]
    })
  },

  onReminderTimeChange: function (e) {
    this.setData({
      'settings.reminderTime': e.detail.value
    })
  },

  onAutoArchiveExpiredToggle: function (e) {
    this.setData({
      'settings.autoArchiveExpired': e.detail.value
    })
  },

  onAutoArchiveEmptyToggle: function (e) {
    this.setData({
      'settings.autoArchiveEmpty': e.detail.value
    })
  },

  onCustomFieldInput: function (e) {
    const field = e.currentTarget.dataset.field
    this.setData({
      [`settings.${field}`]: e.detail.value
    })
  },

  onSave: async function () {
    try {
      await settingsApi.set(this.data.settings)
      showToast('保存成功')
    } catch (e) {
      console.error('保存设置失败', e)
      showToast('保存失败')
    }
  },

  onExportData: async function () {
    try {
      const items = await itemApi.getAll()
      const spaces = await spaceApi.getAll()
      const archives = await archiveApi.getAll()
      const settings = await settingsApi.get()

      const data = {
        exportTime: new Date().toISOString(),
        version: '1.0.0',
        items,
        spaces,
        archives,
        settings
      }

      const json = JSON.stringify(data, null, 2)
      const filePath = `${wx.env.USER_DATA_PATH}/stocktrack_backup.json`

      wx.getFileSystemManager().writeFileSync(filePath, json, 'utf8')
      
      wx.showModal({
        title: '导出成功',
        content: `数据已导出到:\n${filePath}\n\n你可以将此文件保存到本地用于备份或迁移。`,
        showCancel: false
      })
    } catch (e) {
      console.error('导出数据失败', e)
      showToast('导出失败')
    }
  },

  onImportData: function () {
    wx.showModal({
      title: '导入数据',
      content: '请选择要导入的 JSON 文件。导入将覆盖现有数据，请确保已备份。',
      success: (res) => {
        if (res.confirm) {
          wx.chooseMessageFile({
            count: 1,
            type: 'file',
            success: async (res) => {
              const file = res.tempFiles[0]
              try {
                const json = wx.getFileSystemManager().readFileSync(file.path, 'utf8')
                const data = JSON.parse(json)

                if (!data.items || !data.spaces) {
                  showToast('无效的文件格式')
                  return
                }

                const confirmed = await showModal('确认导入', `将导入 ${data.items.length} 个物品和 ${data.spaces.length} 个空间，确定继续吗？`)
                if (!confirmed) return

                for (const space of data.spaces) {
                  delete space._id
                  delete space.createTime
                  delete space.updateTime
                  await spaceApi.add(space)
                }

                for (const item of data.items) {
                  delete item._id
                  delete item.createTime
                  delete item.updateTime
                  delete item.archived
                  await itemApi.add(item)
                }

                showToast('导入成功')
              } catch (e) {
                console.error('导入数据失败', e)
                showToast('导入失败')
              }
            },
            fail: () => {
              showToast('选择文件失败')
            }
          })
        }
      }
    })
  },

  onViewPrivacy: function () {
    wx.navigateTo({ url: '/pages/privacy/index' })
  },

  onClearData: async function () {
    const confirmed = await showModal('确认清空', '确定要清空所有数据吗？此操作不可恢复，请先导出备份。')
    if (!confirmed) return

    try {
      const items = await itemApi.getAll()
      for (const item of items) {
        await itemApi.delete(item._id)
      }

      const spaces = await spaceApi.getAll()
      for (const space of spaces) {
        await spaceApi.delete(space._id)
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