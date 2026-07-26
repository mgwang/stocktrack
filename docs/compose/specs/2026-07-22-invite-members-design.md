# 邀请成员 + 物品归属 设计文档

## [S1] 问题

当前物品归属仅用字符串 `user` 字段表示，无法关联真实用户身份。需要支持多人共享库存，通过邀请码机制添加成员，物品归属与成员身份绑定。

## [S2] 架构概览

**新增集合：**
- `invites` — 邀请码记录（inviter_openid, invite_code, status, expireTime）
- `members` — 成员关系（openid, nickName, avatarUrl, joinTime）

**修改集合：**
- `items` — `user` 字段废弃，替换为 `owner_openid`（关联 members.openid）+ `owner_name`（冗余昵称）

**新增云函数（5个）：**
- `inviteCreate` — 生成7天有效邀请码
- `inviteAccept` — 验证邀请码 + 写入 members 表
- `removeMember` — 删除成员 + 置空其物品归属
- `updateOwnerName` — 昵称修改后批量同步 items.owner_name
- `getMembers` — 获取当前用户可见的成员列表

## [S3] 邀请流程

1. 设置页 → 成员管理 → "邀请成员" → 调用 `inviteCreate` 云函数
2. 云函数生成6位随机邀请码，存入 invites 表（expireTime = 7天后）
3. 返回小程序页面路径 `pages/index/index?inviteCode=xxx`，用户复制链接
4. 被邀请者点击链接打开小程序
5. `app.onLaunch` 读取 `options.inviteCode`，调用 `inviteAccept` 云函数
6. 云函数验证：邀请码存在、未过期、未使用 → 写入 members 表 → 更新邀请码状态为 used
7. 被邀请者身份不区分：匿名用户先获取 openid，已绑定用户直接使用，逻辑相同

**安全限制：** 同一 openid 连续邀请失败 5 次，锁定 1 小时，防止暴力枚举。

## [S4] 成员管理 UI

设置页新增"成员管理"区域：
- 成员列表：头像 + 昵称 + 加入时间
- 当前用户排首位，标注"（我）"
- 其他成员右侧显示"移除"按钮
- "邀请成员"按钮在列表底部

## [S5] 物品归属选择器

add/edit 页面的"归属用户"改为 picker，数据源为 members 表：
- 选项：所有成员昵称列表
- 新增时默认选中当前用户
- 编辑时默认选中该物品 `owner_openid` 对应的成员；若 `owner_openid` 为 null，显示"未分配"（仅展示状态，下拉选项不含"未分配"）
- 提交时写入 `owner_openid` + `owner_name`

## [S6] 物品列表筛选

库存页筛选面板所有筛选项（归属人、分类、储存位置、标签等）末尾统一增加"（空值）"选项：
- 选择"（空值）"时：筛选对应字段为 null 或空字符串的物品
- 选择具体值时：筛选对应字段匹配的物品
- 不选择时：显示全部

归属人筛选特殊逻辑：
- 选择"（空值）"时：`where({ owner_openid: null })`
- 选择具体成员时：`where({ owner_openid: 该成员openid })`

当前使用客户端过滤（items 全量拉取后前端筛选），后续可升级为云函数过滤。

## [S7] 昵称同步

设置页修改昵称后，需同步更新三处：
1. **users 表** — 更新当前用户的 nickName
2. **members 表** — 更新当前用户的 nickName
3. **items 表** — 批量更新 `owner_openid == 当前用户openid` 的所有记录的 `owner_name` 为新昵称

**注意：** items 表中属于该用户的历史记录可能很多（几百上千条），云函数内需分批更新（每次最多 100 条），避免超时。

## [S8] 成员删除

调用 `removeMember` 云函数：
1. 禁止删除自己
2. 查询该成员名下物品数量
3. 将物品 `owner_openid` 和 `owner_name` 置为 null
4. 从 members 表删除该成员
5. 返回 unassignedCount

前端提示：
- 有物品："已移除XXX，X件物品已变为无归属用户"
- 无物品："已移除XXX"

## [S9] 数据迁移

开发版有真实测试数据，需编写一次性迁移云函数 `migrateItems`。

**迁移逻辑：**
1. 新增 `owner_openid` 和 `owner_name` 字段到 items 表
2. 读取所有 items 记录
3. 将现有 `user` 字段值填入 `owner_name`
4. 根据 members 表的 `nickName` 精确匹配（`user === nickName`）获取 `owner_openid`，匹配不到则置 null
5. 在云开发控制台手动执行一次

**迁移完成后：**
- 删除代码中所有 `user` 字段的引用
- `migrateItems` 云函数从项目中移除

## [S10] 权限与安全

- 所有数据库操作通过云函数完成
- 云函数内通过 `wxContext.OPENID` 获取操作者身份
- invites/members 集合权限：仅创建者可读写
- members 表为全局共享关系，`getMembers` 返回所有成员，不按邀请人过滤
- 成员删除时必须先更新 items 再删 members，避免循环依赖

## [S11] 修改文件清单

| 文件 | 改动 |
|------|------|
| `app.js` | onLaunch 截取 inviteCode 参数 |
| `pages/index/index.js` | 筛选逻辑支持 owner_openid 过滤 |
| `pages/index/index.wxml` | 筛选面板新增归属人选项 |
| `pages/item/add.js` | 归属人 picker 数据源改为 members 表 |
| `pages/item/add.wxml` | 归属人 picker（已在上轮修改） |
| `pages/item/edit.js` | 同 add.js |
| `pages/item/edit.wxml` | 同 add.wxml |
| `pages/settings/index.js` | 成员管理、邀请、删除、昵称同步 |
| `pages/settings/index.wxml` | 成员管理区域 |
| `utils/db.js` | 新增 memberApi、inviteApi，itemApi 字段迁移 |
| `cloudfunctions/inviteCreate/` | 新建 |
| `cloudfunctions/inviteAccept/` | 新建 |
| `cloudfunctions/removeMember/` | 新建 |
| `cloudfunctions/updateOwnerName/` | 新建 |
| `cloudfunctions/getMembers/` | 新建 |
| `cloudfunctions/migrateItems/` | 一次性迁移脚本，执行后移除 |
