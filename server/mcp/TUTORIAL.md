# DSphere MCP Server 使用教程

本教程帮助你快速接入 DSphere MCP Server，让 AI 客户端（Cursor、Claude Desktop、Cline 等）直接操作公司工单系统和 AI 对话能力。

---

## 目录

1. [什么是 MCP](#1-什么是-mcp)
2. [前置条件](#2-前置条件)
3. [快速开始：本地 stdio 模式](#3-快速开始本地-stdio-模式)
4. [远程 HTTP 模式配置](#4-远程-http-模式配置)
5. [在各客户端中接入](#5-在各客户端中接入)
6. [可用工具详解](#6-可用工具详解)
7. [实际使用场景](#7-实际使用场景)
8. [常见问题](#8-常见问题)

---

## 1. 什么是 MCP

MCP（Model Context Protocol）是一个标准协议，让 AI 助手能够调用外部工具。通过 DSphere MCP Server，你可以在 Cursor 里直接说"帮我查一下最近的紧急工单"，AI 会自动调用工单系统 API 获取数据。

**支持两种接入方式：**

| 模式 | 适用场景 | 特点 |
|------|----------|------|
| **stdio（本地）** | 开发者在本机使用 | 无需网络，通过进程通信 |
| **HTTP（远程）** | 团队共享 / 远程办公 | 通过服务端 `/mcp` 端点，需 token 认证 |

---

## 2. 前置条件

- DSphere 主服务正在运行（默认 `http://localhost:3000`）
- Node.js 18+
- 安装 MCP Server 依赖：

```bash
cd server/mcp
npm install
```

---

## 3. 快速开始：本地 stdio 模式

最简单的接入方式，3 分钟搞定。

### 第 1 步：测试 MCP Server 能否正常启动

```bash
cd server/mcp
DSPHERE_BASE_URL=http://localhost:3000 \
DSPHERE_MCP_PERMISSION=read \
node index.js
```

如果看到 `[dsphere-mcp] stdio mode | permission=read baseUrl=http://localhost:3000`，说明启动成功。按 `Ctrl+C` 退出。

### 第 2 步：用 MCP Inspector 交互式测试

```bash
npx @modelcontextprotocol/inspector node server/mcp/index.js
```

Inspector 会打开一个 Web 界面，你可以在里面手动调用每个工具，验证数据是否正确返回。

### 第 3 步：配置你的 AI 客户端

以 **Cursor** 为例，在项目根目录创建 `.cursor/mcp.json`：

```json
{
  "mcpServers": {
    "dsphere-tickets": {
      "command": "node",
      "args": ["/你的路径/your-project/server/mcp/index.js"],
      "env": {
        "DSPHERE_BASE_URL": "http://localhost:3000",
        "DSPHERE_USER_ID": "1",
        "DSPHERE_USER_NAME": "admin",
        "DSPHERE_USER_ROLE": "Admin",
        "DSPHERE_MCP_PERMISSION": "write"
      }
    }
  }
}
```

> 将 `/你的路径/` 替换为实际的项目绝对路径。

重启 Cursor 后，你就可以在对话中使用工单相关工具了。

---

## 4. 远程 HTTP 模式配置

适合团队共享使用，或服务部署在远程服务器上的场景。

### 第 1 步：在页面中开启 MCP

1. 登录 DSphere 系统，进入 **Settings（设置）**
2. 点击左侧 **MCP Services** 标签
3. 打开 **Enable MCP Remote Access** 开关
4. 设置 **Access Token**（建议设置一个强密码，如 `mcp-prod-2026-xxxxx`）
5. 选择 **Permission Level**：
   - `Read Only` — 仅查询，安全无副作用
   - `Read + Write` — 可创建/修改工单、使用 AI 对话
6. 点击页面底部 **Save** 保存

> 保存后立即生效，无需重启服务。

### 第 2 步：验证远程端点

```bash
# 测试 MCP 是否已启用（应返回 MCP 协议响应）
curl -X POST https://your-domain.com/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your-token-here" \
  -d '{
    "jsonrpc": "2.0",
    "method": "initialize",
    "params": {
      "protocolVersion": "2025-03-26",
      "capabilities": {},
      "clientInfo": { "name": "test", "version": "1.0" }
    },
    "id": 1
  }'
```

**正常响应示例：**

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "protocolVersion": "2025-03-26",
    "capabilities": { "tools": {} },
    "serverInfo": { "name": "dsphere-tickets", "version": "1.0.0" }
  }
}
```

**如果 MCP 未启用，会返回：**

```json
{ "error": "MCP service is not enabled. Enable it in Settings → MCP." }
```

### 第 3 步：配置客户端（HTTP 模式）

在 `.cursor/mcp.json` 或 `claude_desktop_config.json` 中：

```json
{
  "mcpServers": {
    "dsphere-tickets": {
      "url": "https://your-domain.com/mcp",
      "headers": {
        "Authorization": "Bearer your-token-here"
      }
    }
  }
}
```

### 快捷操作：一键复制配置

在 Settings → MCP Services 页面中，开启 MCP 后会显示一个 **Copy Client Config** 按钮，点击即可复制预填好端点地址的配置模板。

---

## 5. 在各客户端中接入

### Cursor

**stdio 模式** — 在项目 `.cursor/mcp.json` 中：

```json
{
  "mcpServers": {
    "dsphere-tickets": {
      "command": "node",
      "args": ["/absolute/path/to/your-project/server/mcp/index.js"],
      "env": {
        "DSPHERE_BASE_URL": "http://localhost:3000",
        "DSPHERE_USER_ID": "1",
        "DSPHERE_USER_NAME": "admin",
        "DSPHERE_USER_ROLE": "Admin",
        "DSPHERE_MCP_PERMISSION": "write"
      }
    }
  }
}
```

**HTTP 模式** — 同上文件：

```json
{
  "mcpServers": {
    "dsphere-tickets": {
      "url": "https://dsphere.your-company.com/mcp",
      "headers": {
        "Authorization": "Bearer mcp-prod-2026-xxxxx"
      }
    }
  }
}
```

### Claude Desktop

编辑 `~/Library/Application Support/Claude/claude_desktop_config.json`（macOS）：

```json
{
  "mcpServers": {
    "dsphere-tickets": {
      "command": "node",
      "args": ["/absolute/path/to/your-project/server/mcp/index.js"],
      "env": {
        "DSPHERE_BASE_URL": "http://localhost:3000",
        "DSPHERE_USER_ID": "1",
        "DSPHERE_USER_ROLE": "Admin",
        "DSPHERE_MCP_PERMISSION": "write"
      }
    }
  }
}
```

### Cline (VS Code)

在 Cline 设置中添加 MCP Server → 选择 stdio 或 HTTP 模式，参数同上。

---

## 6. 可用工具详解

### 查询类工具（read 权限即可）

#### `list_tickets` — 查询工单列表

```
参数：
  status      可选  筛选状态 (Open / In Progress / Pending Customer / Resolved / Closed)
  priority    可选  筛选优先级 (Urgent / High / Medium / Low)
  assignee_id 可选  筛选负责人ID
  customer_id 可选  筛选客户ID
  q           可选  关键词搜索
  page        可选  页码，默认 1
  page_size   可选  每页条数，默认 20
```

**对 AI 说：** "列出所有紧急工单" → AI 调用 `list_tickets(priority="Urgent")`

#### `get_ticket` — 工单详情

```
参数：
  ticket_id   必填  工单ID
```

**对 AI 说：** "看一下工单 #42 的详情" → AI 调用 `get_ticket(ticket_id="42")`

返回内容包括：标题、状态、优先级、分类、客户、负责人、描述、根因、解决方案、事件历史。

#### `search_tickets` — 搜索工单

```
参数：
  q           必填  搜索关键词
  status      可选  状态筛选
  page_size   可选  返回条数，默认 10
```

**对 AI 说：** "搜索和登录相关的工单" → AI 调用 `search_tickets(q="登录")`

#### `list_ai_models` — 查看可用 AI 模型

无参数。返回系统中配置的所有 AI 模型列表（不含密钥）。

#### `get_chat_history` — 获取 AI 对话历史

```
参数：
  session_id  必填  会话ID
  limit       可选  最大返回条数，默认 50
```

---

### 操作类工具（需要 write 权限）

#### `create_ticket` — 创建工单

```
参数：
  title       必填  工单标题
  customer_id 必填  客户ID
  description 可选  工单描述
  priority    可选  优先级，默认 Medium
  category    可选  工单分类
  assigned_to 可选  负责人ID
```

**对 AI 说：** "帮客户 A 创建一个关于系统卡顿的紧急工单" → AI 调用 `create_ticket(title="系统卡顿", customer_id="xxx", priority="Urgent")`

#### `update_ticket_status` — 更新工单状态

```
参数：
  ticket_id   必填  工单ID
  status      必填  目标状态
  reason      可选  变更原因
```

**对 AI 说：** "把工单 #42 标记为已解决" → AI 调用 `update_ticket_status(ticket_id="42", status="Resolved")`

#### `update_ticket_assignment` — 变更负责人

```
参数：
  ticket_id   必填  工单ID
  assigned_to 必填  新负责人ID
  reason      可选  变更原因
```

#### `add_ticket_comment` — 添加工单评论

```
参数：
  ticket_id   必填  工单ID
  content     必填  评论内容
```

**对 AI 说：** "在工单 #42 上添加备注：已联系客户确认问题"

#### `update_ticket_resolution` — 填写解决方案

```
参数：
  ticket_id          必填  工单ID
  root_cause         可选  根因分析
  resolution_summary 可选  解决方案
  close              可选  是否同时关闭工单，默认 false
```

#### `ai_chat` — AI 对话

```
参数：
  message      必填  用户消息
  session_id   可选  会话ID（多轮对话）
  provider     可选  指定 AI 提供商
  model_name   可选  指定模型
```

**对 AI 说：** "用 deepseek 帮我翻译这段文字" → AI 调用 `ai_chat(message="...", provider="deepseek")`

#### `analyze_ticket` — AI 分析工单

```
参数：
  ticket_id   必填  待分析的工单ID
```

AI 会读取工单内容，给出建议的分类、优先级和负责人方向。

**对 AI 说：** "分析一下工单 #42 应该怎么处理"

#### `summarize_tickets` — AI 汇总工单

```
参数：
  customer_id 可选  按客户筛选
  days        可选  回溯天数，默认 7
  status      可选  按状态筛选
```

AI 会汇总工单数据，生成包含总数、状态分布、优先级分布、关键问题和建议行动的摘要报告。

**对 AI 说：** "汇总一下客户 A 最近一周的工单情况"

---

## 7. 实际使用场景

### 场景 1：晨会快速了解工单状态

> **你说：** "汇总一下当前所有 Open 和 In Progress 的工单"
>
> **AI 调用：** `summarize_tickets(status="Open")` + `summarize_tickets(status="In Progress")`
>
> **AI 返回：** 一份包含工单数量、优先级分布、关键问题的摘要报告

### 场景 2：自动分析新工单

> **你说：** "分析一下工单 #158，给出处理建议"
>
> **AI 调用：** `analyze_ticket(ticket_id="158")`
>
> **AI 返回：** 建议分类为"系统Bug"、优先级"High"、建议分配给后端团队

### 场景 3：批量处理工单

> **你说：** "搜索所有关于'登录失败'的工单，逐个添加评论说'已在 v3.2 中修复，请更新后验证'"
>
> **AI 调用：** `search_tickets(q="登录失败")` → 获取列表 → 对每个工单调用 `add_ticket_comment(...)`

### 场景 4：代码开发中随手查工单

在 Cursor 中写代码时：

> **你说：** "查一下工单 #99 的描述，我需要了解客户报告的具体错误信息"
>
> **AI 调用：** `get_ticket(ticket_id="99")`
>
> AI 直接把错误描述展示在对话中，你不用切换到工单系统页面

### 场景 5：结合 AI 能力辅助工单处理

> **你说：** "用 AI 帮我写一段工单 #42 的根因分析和解决方案，然后填入并关闭工单"
>
> **AI 调用：**
> 1. `get_ticket(ticket_id="42")` — 读取工单信息
> 2. `ai_chat(message="根据以下工单信息写一段根因分析...")` — AI 生成文本
> 3. `update_ticket_resolution(ticket_id="42", root_cause="...", resolution_summary="...", close=true)` — 填写并关闭

---

## 8. 常见问题

### Q: stdio 模式和 HTTP 模式选哪个？

| 情况 | 推荐模式 |
|------|----------|
| 本地开发，服务跑在 localhost | **stdio** — 配置简单，无需 token |
| 服务部署在远程服务器 | **HTTP** — 通过域名访问 |
| 团队多人共享同一服务 | **HTTP** — 统一端点 + token 管理 |
| 对安全性要求高 | **HTTP** — 支持 token 认证 |

### Q: 设置 read 还是 write 权限？

- **日常查询、晨会报告** → `read` 足够且更安全
- **需要创建/修改工单、使用 AI 对话** → `write`

### Q: 页面配置保存后多久生效？

最多 5 秒（内部有 5s 配置缓存），无需重启服务。

### Q: token 丢了怎么办？

在 Settings → MCP Services 中重新设置一个新 token，保存即可。旧 token 立即失效。

### Q: 看到 "MCP service is not enabled" 怎么办？

说明页面中 MCP 开关未打开。去 Settings → MCP Services 打开 Enable MCP Remote Access 开关并保存。

### Q: 看到 "Unauthorized: invalid or missing MCP token" 怎么办？

客户端配置中的 `Authorization: Bearer xxx` 与页面中设置的 Access Token 不一致。检查并统一即可。

### Q: 速率限制触发了怎么办？

等待 1 分钟后自动恢复。限制规则：
- AI 工具（`ai_chat`、`analyze_ticket`、`summarize_tickets`）：10 次/分钟
- 写操作（`create_ticket`、`update_*`、`add_comment`）：30 次/分钟
- 读操作（`list_tickets`、`get_ticket`、`search_tickets`）：60 次/分钟

### Q: 如何查看 MCP 操作的审计日志？

所有通过 MCP 发起的操作在系统审计日志中会标记 `x-request-source: mcp`，可按此字段筛选。

---

## 附录：环境变量速查

| 变量 | 说明 | 默认值 | 使用场景 |
|------|------|--------|----------|
| `DSPHERE_BASE_URL` | DSphere 主服务地址 | `http://localhost:3000` | stdio |
| `DSPHERE_USER_ID` | 操作用户 ID | `1` | stdio |
| `DSPHERE_USER_NAME` | 操作用户名 | `admin` | stdio |
| `DSPHERE_USER_ROLE` | 用户角色 | `Admin` | stdio |
| `DSPHERE_MCP_PERMISSION` | 权限级别 | `read` | stdio / HTTP 回退 |
| `DSPHERE_MCP_ENABLED` | HTTP 模式开关 | `false` | HTTP 回退（优先用页面配置） |
| `DSPHERE_MCP_TOKEN` | HTTP 认证 token | (空) | HTTP 回退（优先用页面配置） |
