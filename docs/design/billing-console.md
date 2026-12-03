# FE-030 · 计费控制台设计

状态：待确认。对应 [FE-030](../tasks/FE-030.md)，后端契约核对至 `8982e0a`。

## 页面与状态

- **钱包**沿用开放平台的 `Page`、`Card`、表格和详情抽屉。列表展示 AppID、余额、冻结金额、状态、更新时间和操作。AppID 搜索过滤已加载的钱包。没有匹配钱包时显示「该客户端尚未开通钱包」，并为具备操作权限的用户提供开通入口。
- **开通**通过弹窗选择客户端，使用客户端名称和 AppID 作为选项标签。候选为当前用户拥有、启用且尚未出现在钱包列表中的客户端。提交成功后刷新列表，并显示新钱包的零余额。
- **充值**弹窗包含金额和必填备注。备注去掉首尾空白后必须非空，并满足后端 500 字节上限。成功后刷新余额；失败时在弹窗内展示后端消息并保留输入。
- **流水**抽屉加载选中钱包的流水，展示类型、金额、变动后余额、调用 ID 和时间。`topup` 显示为「充值」，`settle` 显示为「扣费」，`freeze` 和 `release` 分别显示为「冻结」和「解冻」。有调用 ID 时可复制。
- **兑换码**列表展示面额、状态、创建时间、过期时间和使用方 AppID。状态选项为全部、未使用、已使用和已过期，筛选改变时回到第一页，由后端分页。空过期时间显示「长期有效」，空使用方显示「—」。
- **生成兑换码**弹窗包含面额、整数数量（1–100）及可选的未来有效期。成功时在同一弹窗显示全部码，提供「复制全部」和「下载 .txt」，并提示「关闭后无法再次查看」。关闭时立即清除明文，离开页面或权限丢失时也清除。复制内容和下载文件均为每行一码；文件使用临时 Blob URL，下载后释放。页面只在弹窗内持有明文，列表、浏览器存储、导航地址、日志和验收证据均不保留真实码值。
- 列表、抽屉和客户端选择提供加载、空结果和失败状态。读取失败显示后端消息和重试入口；写操作提交期间禁用重复点击。旧请求的响应不能覆盖新筛选结果或重新打开已关闭的弹窗。

## API 契约

接口路径相对于 `/api/v1`。沿用应用请求客户端及其响应包络解包机制。

| 请求 | 请求参数与结果 |
| --- | --- |
| `GET /admin/wallets` | `data` 为当前用户拥有的钱包数组，包含 `id`、`app_id`、`currency`、`balance_cents`、`frozen_cents`、`available_cents`、`status`、`updated_at` 和 `version`。 |
| `GET /admin/api-clients` | 复用 `getGatewayClientsApi`。`data` 为当前用户拥有的客户端数组，使用 `name`、`app_id` 和 `status` 建立选项。 |
| `POST /admin/wallets` | 提交 `{ app_id }`，返回钱包。 |
| `POST /admin/wallets/{id}/recharge` | 提交 `{ amount_cents, note }`，返回更新后的钱包。 |
| `GET /admin/wallets/{id}/txns` | `data` 为最近流水数组，包含 `id`、`type`、`amount_cents`、`balance_after_cents`、可选 `call_id` 和 `occurred_at`。 |
| `POST /admin/recharge-codes` | 提交 `{ amount_cents, count, expires_at? }`。首次成功的 `data` 为 `{ id, code }[]`，同键重放只返回 `{ delivered: true }`。 |
| `GET /admin/recharge-codes` | 参数为 `status`（省略或空值表示全部，其他值为 `unused`、`used`、`expired`）、`page` 和 `page_size`。`data` 为 `{ list, total, page, page_size }`。每行包含 `id`、`amount_cents`、`currency`、`status`、`created_at`、`expires_at`、`used_at` 和 `used_by_app_id`。 |

金额按十进制字符串读取，校验大于零且最多两位小数，再用整数运算转为分。提交前检查结果可用 JavaScript 安全整数准确表示。表格按两位小数展示元。时间按本地时间展示，有效期以 RFC3339 UTC 提交。

每次写操作携带 `Idempotency-Key`。同一个弹窗内重试未改动的提交复用原键，明确提交不同内容时使用新键。若生成请求只返回已交付标记，提示本批已经生成且无法找回明文，并刷新列表。

## 权限与待确认项

| 功能 | FE-030 §2.3 | `8982e0a` 后端 |
| --- | --- | --- |
| 钱包菜单、列表和流水 | `billing:wallet:list` | `billing:wallet:list` |
| 兑换码菜单和列表 | `billing:wallet:list` | `billing:wallet:recharge` |
| 开通钱包、充值、生成兑换码 | `billing:wallet:recharge` | `billing:wallet:recharge` |
| 开通时读取客户端选项 | 卡片指定 `GET /admin/api-clients` | `gateway:client:list` |

后端通过 `/auth/menus` 投影菜单。仅拥有 `billing:wallet:list` 的账号当前看不到兑换码菜单，直接调用列表接口会返回 403。要保留前端任务卡的只读角色，后端需把兑换码菜单和 `GET` 的权限都调整至 `billing:wallet:list`，生成接口继续采用 `billing:wallet:recharge`。若以当前后端为准，兑换码页整体采用 `billing:wallet:recharge`，验收第 9 条需同时记录钱包写操作隐藏和兑换码页面不可访问。

建议按现有客户端查询权限控制开通入口，即开通需要 `billing:wallet:recharge` 与 `gateway:client:list`。钱包充值和生成兑换码不依赖网关客户端列表权限。

组件按后端菜单提供的键注册，权限不足时在组件入口或 API 403 响应处展示共用 403 页面。对于后端已经从投影移除的路径，当前动态路由会落到 404。若这类直访也必须显示 403，需要后端提供受拒绝路由信息，供前端跳转到共用 403 页。
