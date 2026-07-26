const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async () => {
  const items = await db.collection('items').get()
  let migrated = 0
  for (const item of items.data) {
    const user = item.user || ''
    await db.collection('items').doc(item._id).update({
      data: {
        owner_name: user,
        user: db.command.remove()
      }
    })
    migrated++
  }
  return { migrated }
}