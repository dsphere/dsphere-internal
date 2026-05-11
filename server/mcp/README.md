# DSphere MCP Server

将 DSphere Internal 的工单管理和 AI 对话能力通过 [MCP (Model Context Protocol)](https://modelcontextprotocol.io/) 暴露，供 Cursor、Claude Desktop、Cline 等 AI 客户端调用。

## 安装

```bash
cd server/mcp
npm install
```

## 两种接入模式

### 1. stdio 模式（本地直连）

本地 AI 客户端通过 stdin/stdout 与 MCP Server 直接通信，无需网络。

```bash
DSPHERE_MCP_PERMISSION=write node server/mcp/index.js
```

### 2. HTTP 远程模式（Streamable HTTP）

通过主服务 `/mcp` 端点远程调用，支持 SSE 长连接。**需在页面中启用**。

## 配置

### 方式 A：页面配置（推荐，HTTP 远程模式）

在 **Settings → MCP Services** 中配置：

| 设置项 | 说明 |
|--------|------|
| Enable MCP Remote Access | 启用/禁用远程 MCP 服务 |
| Access Token | Bearer Token 认证密钥（留空则不鉴权） |
| Permission Level | `read`（只读）或 `write`（读写） |

配置保存后立即生效，无需重启服务。

### 方式 B：环境变量（stdio 模式 / 回退）

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `DSPHERE_BASE_URL` | 主服务地址 | `http://localhost:3000` |
| `DSPHERE_USER_ID` | 操作用户 ID | `1` |
| `DSPHERE_USER_NAME` | 操作用户名 | `admin` |
| `DSPHERE_USER_ROLE` | 操作用户角色 | `Admin` |
| `DSPHERE_MCP_PERMISSION` | 权限级别 (`read` / `write`) | `read` |

> 优先级：页面配置 (system_settings) > 环境变量

## 权限级别

- **read**（默认）：仅暴露查询类工具，无副作用
- **write**：暴露全部工具，包含创建/修改/AI对话

### read 模式工具

| 工具 | 说明 |
|------|------|
| `list_tickets` | 查询工单列表 |
| `get_ticket` | 工单详情 |
| `search_tickets` | 搜索工单 |
| `list_ai_models` | 可用 AI 模型列表 |
| `get_chat_history` | AI 对话历史 |

### write 模式额外工具

| 工具 | 说明 |
|------|------|
| `create_ticket` | 创建工单 |
| `update_ticket_status` | 更新工单状态 |
| `update_ticket_assignment` | 变更负责人 |
| `add_ticket_comment` | 添加评论 |
| `update_ticket_resolution` | 填写解决方案 |
| `ai_chat` | AI 对话 |
| `analyze_ticket` | AI 分析工单 |
| `summarize_tickets` | AI 汇总工单 |

## 速率限制

| 类型 | 限制 |
|------|------|
| AI 工具 | 10 次/分钟 |
| 写操作 | 30 次/分钟 |
| 读操作 | 60 次/分钟 |

## 客户端配置

### Cursor（stdio 模式）

在 `.cursor/mcp.json` 中添加：

```json
{
  "mcpServers": {
    "dsphere-tickets": {
      "command": "node",
      "args": ["/path/to/your-project/server/mcp/index.js"],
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

### Cursor / Claude Desktop（HTTP 远程模式）

```json
{
  "mcpServers": {
    "dsphere-tickets": {
      "url": "https://your-domain.com/mcp",
      "headers": {
        "Authorization": "Bearer <your-token>"
      }
    }
  }
}
```

### Claude Desktop（stdio 模式）

在 `claude_desktop_config.json` 中添加：

```json
{
  "mcpServers": {
    "dsphere-tickets": {
      "command": "node",
      "args": ["/path/to/your-project/server/mcp/index.js"],
      "env": {
        "DSPHERE_BASE_URL": "http://localhost:3000",
        "DSPHERE_USER_ID": "1",
        "DSPHERE_USER_ROLE": "Admin",
        "DSPHERE_MCP_PERMISSION": "read"
      }
    }
  }
}
```

## 调试

使用 MCP Inspector 进行交互式测试：

```bash
npx @modelcontextprotocol/inspector node server/mcp/index.js
```

## 安全说明

- **认证**：HTTP 远程模式使用 Bearer Token 认证，token 通过页面配置或环境变量设定
- **审计**：所有 MCP 操作在主服务审计日志中标记来源为 `mcp`（通过 `x-request-source` header）
- **脱敏**：`list_ai_models` 不返回 API 密钥
- **日志**：输出到 stderr，不记录 AI 对话完整内容
- **最小权限**：默认 read 模式，需显式配置才能启用写操作
- **按需加载**：页面配置关闭 MCP 后，服务完全不加载 MCP SDK，零性能开销
