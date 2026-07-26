# 成员管理模块 设计文档

## [S1] 问题

物品归属用字符串 `user` 字段表示，无法统一管理。需要一个成员列表，用户可以添加/编辑/删除成员名称，物品归属从成员列表中选择，确保名称一致性。

## [S2] 架构概览

**成员定义：** 用户手动创建的名称标签（如"张三""李四"），用于标记物品归属。不是真实微信用户，无 openid 关联。

**新增集合：**
- `members` — `{ _id, name, createTime }`

**修改集合：**
- `items` — `user` 字段废弃，替换为 `owner_name`（关联 members.name）

**无需云函数：** 所有操作通过客户端直接读写云数据库完成。

## [S3] 成员 CRUD

| 操作 | 逻辑 |
|------|------|
| **添加** | 弹窗输入名称 → 校验非空 + 不重名 → 写入 members 集合 |
| **编辑** | 弹窗修改名称 → 校验非空 + 不重名 → 更新 members.name → 批量更新 items 中 `owner_name == 旧名称` 的记录为新名称 |
| **删除** | 确认弹窗 → 查询该成员名下物品数量 → 置空 items.owner_name → 删除 members 记录 |
| **列表** | 查询 members 集合，按 createTime 倒序 |

## [S4] 设置页 UI

入口：设置页，自动归档下方新增"成员管理" block。

**成员列表：**
- 每项：头像占位（首字母圆圈）+ 名称 + ✏️编辑 + 🗑️删除
- 空状态：`暂未添加成员，点击下方添加`
- 添加按钮：`+ 添加成员`

**添加弹窗：**
- 标题：`添加成员`
- 输入框 placeholder：`请输入成员名称`
- 按钮：`取消` | `添加`
- 校验：`名称不能为空` / `该成员已存在`

**编辑弹窗：**
- 标题：`修改成员名称`
- 输入框默认值：当前名称
- 按钮：`取消` | `保存`
- 校验：`名称不能为空` / `该名称已存在`
- 成功提示：`已更新成员名称，已同步 X 件物品`

**删除确认：**
- 无物品：`确定要移除"XXX"吗？` → `移除`
- 有物品：`"XXX" 名下共有 X 件物品，删除后这些物品将变为无归属用户状态，确定移除吗？` → `确认移除`
- 成功提示：`已移除`

## [S5] 物品归属选择器

add/edit 页面"归属用户"改为 picker，数据源为 members 集合：
- 选项：所有成员名称
- 新增时默认选中第一个成员
- 编辑时按 `owner_name` 匹配回显
- 提交时写入 `owner_name`

## [S6] 数据迁移

编写一次性迁移云函数 `migrateItems`：
1. 读取所有 items 记录
2. 将 `user` 字段值复制到 `owner_name`
3. 在云开发控制台手动执行一次
4. 迁移完成后删除云函数 + 代码中所有 `user` 引用

## [S7] 修改文件清单

| 文件 | 改动 |
|------|------|
| `utils/db.js` | 新增 `memberApi`（getAll/add/update/delete/countByOwner） |
| `pages/settings/index.js` | 成员管理 CRUD 逻辑 |
| `pages/settings/index.wxml` | 成员管理区域 + 弹窗 |
| `pages/settings/index.wxss` | 成员列表样式 |
| `pages/item/add.js` | 归属人 picker 数据源改为 members |
| `pages/item/edit.js` | 同 add.js |
| `pages/item/add.wxml` | picker（已实现） |
| `pages/item/edit.wxml` | picker（已实现） |
| `app.js` | 移除 user 字段相关逻辑 |
| `cloudfunctions/migrateItems/` | 一次性迁移脚本 |
