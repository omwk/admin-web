# FE-021 真实 API 验收

- 时间：2026-11-30（Asia/Shanghai）
- 页面：`http://127.0.0.1:5174`
- API：`http://127.0.0.1:18080`
- 回显服务：`127.0.0.1:3000`，仅本机监听

## 实际响应

| 步骤 | HTTP | 关键字段 |
| --- | --: | --- |
| 创建无认证接入 `联调验证` | 201 | `id=28`, `auth_type=none`, `base_url=http://127.0.0.1:3000` |
| 测试连接 | 200 | `ok=true`, `status_code=200`, `latency_ms=1` |
| 创建 ping 端点 | 201 | `id=20`, `method=GET`, `path=/ping` |
| 调试 ping | 200 | `status_code=200`, `latency_ms=0`, `response={"ok":true}` |
| 创建 echo 端点 | 201 | `id=21`, `method=POST`, `path=/echo`, 声明参数 `message/body/string` |
| 调试 echo，`message=hello` | 200 | `status_code=200`, `latency_ms=1`, `response={"message":"hello"}` |
| 查询调用日志 | 200 | 两条 `caller=debug` 记录，code 为 `echo` 和 `ping` |
| 创建 API Key 凭据截图定义 | 201 | `id=29`, `auth_type=api_key` |
| 查看凭据 | 200 | `configured=true`, `hint=dem…ly`, 明文只在弹窗显示 60 秒 |
| 删除 echo、ping 端点 | 各 204 | `id=21`、`id=20` |
| 删除 API Key 与无认证定义 | 各 204 | `id=29`、`id=28` |
| 验收后查询接入列表 | 200 | `total=0`, `list=[]` |

## 截图

- [04-credentials.png](./04-credentials.png)
- [10-debug-result.png](./10-debug-result.png)
- [13-call-logs.png](./13-call-logs.png)

## 清理

临时回显服务、本轮启动的前端开发服务均已停止。删除 API 使接入定义与端点标记为 deleted。验收结束后在本地 `TEST_DATABASE_URL` 对应数据库执行定向清理，物理删除本次关联的 2 条调用日志、2 条已软删除端点和 2 条已软删除接入定义。审计清理使用后端维护事务标志，限定 `tenant_id=1`、`resource_type=integration`、本次资源 ID `2–29`、`integration.*` 动作及本次验收时间段，删除 126 条事件，复查剩余 0 条。最终 API 复查仍为 HTTP 200 且接入列表为空。
