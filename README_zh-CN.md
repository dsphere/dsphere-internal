# DSphere Internal

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18+-green.svg)](https://nodejs.org/)

**DSphere Internal** 是一款多租户企业运营平台，涵盖 CRM、销售、交付项目、工单、人力、研发/质量、财务、审批与 AI 辅助工作流。技术栈为 **React (Vite)** 前端、**Node.js (Express)** 后端与 **MySQL** 数据层，并可选集成 **飞书** 自动化、**大模型**、**DSphere CLI**、**Expo 移动端** 与 **MCP** 等能力。

| 语言 | 说明 |
|------|------|
| English | [README.md](./README.md) |
| 简体中文（本页） | [README_zh-CN.md](./README_zh-CN.md) |
| 更完整的安装与运维说明 | [README-EN.md](./README-EN.md) |

## 功能概览

- **CRM 与销售** — 客户、机构、联系人；报价、订单、回款、价格规则。
- **项目与交付** — 项目全生命周期、交付资产、排期、文档、交付中心。
- **工单** — 工单、自动化、飞书群集成。
- **产品与研发** — 产品路线图、需求、研发项目/任务、Code Review、迭代。
- **质量** — 用例、资产、QA 任务（通过 DSphere CLI 跑 Playwright）。
- **人力** — HR、请假、OKR、招聘。
- **财务** — 费用、发票、交易对手、借款、钱包等。
- **审批** — 审批中心与流程。
- **AI 与智能体** — LLM 网关、会话与记忆、编排、技能、MCP。
- **平台** — 多租户配置、角色、审计、订阅、许可证相关界面。

## 技术栈

| 层次 | 技术 |
|------|------|
| 前端 | React 19、Vite 5、TypeScript、React Router 7、TanStack Query、ECharts |
| 后端 | Node.js（ESM）、Express 4、`ws` |
| 数据 | MySQL 8、Knex 迁移、Prisma 6 |
| 测试 | Jest（前后端）、Playwright（e2e） |
| 移动端 | Expo / React Native（`mobile/`） |
| 容器 | Docker Compose（开发、测试、发布） |

## 可选集成

按环境与租户配置启用：

- **飞书 / Lark** — 机器人、OAuth、自动化、通知。
- **阿里云 OSS** — 对象存储上传。
- **大模型** — OpenAI 兼容适配（如 OpenAI、Anthropic、MiniMax、通义等）。
- **邮件** — SMTP / IMAP。
- **MCP** — `server/mcp/` 对外暴露 MCP 服务。

## 快速开始

### 环境要求

- Node.js **18+** 与 npm  
- **Docker & Docker Compose**（推荐用于 MySQL）  
- 若不使用 Docker 数据库，需本地 **MySQL 8**

### 克隆与安装

```bash
git clone <repository-url>
cd ds-internal
./enable_git_hooks.sh   # macOS/Linux/Git Bash，Windows 见 README-EN.md
cd client && npm install && cd ..
cd server && npm install && cd ..
```

### 环境变量

在**仓库根目录**创建 `.env`（完整模板见 [README-EN.md](./README-EN.md#environment-configuration)）。数据库示例：

```env
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=password
DB_NAME=dsphere_internal
PORT=8443
```

### 数据库（推荐 Docker）

```bash
cd server
docker-compose -f docker-compose-dev.yml up -d
npm run migrate
cd ..
```

### 开发运行

```bash
# 终端 1 — API（在 server/）
cd server && npm run dev

# 终端 2 — 前端（仓库根目录）
npm run dev
```

- 前端开发服务器：由 Vite 打印地址（端口见 `client/vite.config.ts`，常见为 **5173**）。  
- API：**http://localhost:8443**

### Docker 全栈（类发布预览）

```bash
docker-compose -f docker-compose.release.yml up --build
```

浏览器访问 **http://localhost:8443**。

### DSphere CLI（QA _runner）

```bash
cd dsphere-cli
npm install
cp .env.example .env   # 配置 RUNNER_SERVER_URL 等
npm start
```

详见 [dsphere-cli/README.md](./dsphere-cli/README.md)。

## 仓库结构

| 路径 | 说明 |
|------|------|
| `client/` | React SPA（`dsphere-client`） |
| `server/` | Express API、Knex 迁移、Prisma schema |
| `dsphere-cli/` | Playwright QA 桌面 Runner |
| `mobile/` | Expo 移动应用 |
| `e2e/` | 端到端测试 |

## 文档

- **[README-EN.md](./README-EN.md)** — 英文详细安装、日志、离线发布、数据库与测试流程。

## 参与贡献

欢迎提交 Issue 与 Pull Request，请先阅读：

- [CONTRIBUTING.md](./CONTRIBUTING.md) — 流程与验证要求。  
- [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) — 社区准则。

## 安全

负责任地披露安全问题：[SECURITY.md](./SECURITY.md)。

## 许可证

Copyright (c) 2026 Digital Sphere (Hangzhou) Technology Co., Ltd.

本项目采用 [MIT License](LICENSE) 授权。

## 致谢

本项目依赖 React、Vite、Express、Prisma 等众多开源库，完整列表见 `client/package.json`、`server/package.json` 与 `dsphere-cli/package.json`。
