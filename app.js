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

    const { getOpenid, autoArchiveCheck, seedInitialArchives } = require('./utils/db')
    getOpenid().catch(err => console.error('获取openid失败', err))
    autoArchiveCheck()
    seedInitialArchives()
  },

  globalData: {}
})
