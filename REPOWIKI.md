# DSphere Internal — Repository Wiki

> 自动生成于 2026-03-03，基于代码库全量分析。

---

## 目录

1. [项目概览](#1-项目概览)
2. [技术栈](#2-技术栈)
3. [目录结构](#3-目录结构)
4. [架构总览](#4-架构总览)
5. [后端架构 (server/)](#5-后端架构-server)
6. [前端架构 (client/)](#6-前端架构-client)
7. [数据模型](#7-数据模型)
8. [API 路由表](#8-api-路由表)
9. [业务模块详解](#9-业务模块详解)
10. [基础设施与运维](#10-基础设施与运维)

---

## 1. 项目概览

DSphere Internal 是一套**企业级全功能内部管理平台**，采用前后端分离的 Monorepo 架构，覆盖以下核心业务域：

| 业务域 | 说明 |
|--------|------|
| CRM | 客户管理、代理商、联系人、跟进 |
| 销售 | 报价、订单、催款、价格规则 |
| 项目管理 | 销售项目、部署、POC、会议纪要 |
| 研发管理 | RD 项目、任务、迭代、代码评审 |
| 工单系统 | 工单生命周期、评论、附件、需求关联 |
| 产品路线图 | 路线图、需求、PRD、发布历史、头脑风暴 |
| 招聘 | 职位、候选人、面试、AI 评估、邮件监控 |
| 人力资源 | 员工档案、劳动合同、薪酬、病假、OKR |
| 财务 | 费用报销、发票、采购申请、银行账户 |
| QA 测试 | 测试用例、测试清单、自动化运行（Playwright）、环境管理 |
| 知识库 | 条目管理、分类、标签、版本、客户授权 |
| 论坛 | 帖子、评论、点赞 |
| 许可证 | 资源版本、License 生成、预设 |
| BPM | 工作流定义、审批、运行时 |
| AI | 多模型聊天（DeepSeek/ChatGPT/通义/豆包）、发票解析、工单/客户/销售 AI 工具 |

---

## 2. 技术栈

### 前端 (client/)

| 分类 | 技术 |
|------|------|
| 框架 | React 19 + TypeScript |
| 构建 | Vite 5 |
| 路由 | React Router 7 |
| 数据 | TanStack React Query 5 |
| 图表 | Recharts, ECharts |
| 图标 | Lucide React |
| 国际化 | 自建 i18n（`useLanguage().t(key)`） |
| 样式 | CSS + CSS Variables（设计令牌） |
| 工具 | date-fns, pinyin-pro, xlsx, lunar-javascript |

### 后端 (server/)

| 分类 | 技术 |
|------|------|
| 运行时 | Node.js 22 (ES Modules) |
| 框架 | Express 4 |
| 数据库 | MySQL 8.0 |
| ORM | Prisma 6 + Knex 3（迁移） + mysql2 连接池 |
| AI | OpenAI SDK（兼容 DeepSeek/ChatGPT/通义/豆包） |
| 文件 | multer, ali-oss |
| 邮件 | nodemailer, imap-simple, mailparser |
| 文档 | mammoth, pdfkit, pdf-parse |
| 定时 | node-cron |
| 测试 | Jest 30, supertest |

### 桌面 QA Runner (dsphere-cli/)

| 分类 | 技术 |
|------|------|
| 桌面 | Electron |
| 自动化 | Playwright |
| 构建 | electron-builder |

---

## 3. 目录结构

```
dsphere-internal/
├── client/                    # 前端 React 应用 (~456 源文件)
│   ├── components/            # 业务组件（按模块分目录）
│   │   ├── Layout/            # 主布局、侧边栏、头部
│   │   ├── uicontrols/       # 通用 UI 控件 (~50)
│   │   ├── customer/          # 客户管理
│   │   ├── sales/             # 销售
│   │   ├── quote/             # 报价
│   │   ├── order/             # 订单
│   │   ├── project/           # 项目
│   │   ├── rdproject/         # 研发项目
│   │   ├── ticket/            # 工单
│   │   ├── productroadmap/    # 产品路线图
│   │   ├── recruitment/       # 招聘
│   │   ├── hr/                # 人力资源
│   │   ├── expense/           # 费用报销
│   │   ├── costcontrol/       # 成本控制
│   │   ├── qa/                # QA 测试
│   │   ├── knowledge/         # 知识库
│   │   ├── forum/             # 论坛
│   │   ├── license/           # 许可证
│   │   ├── bpm/               # BPM 工作流
│   │   ├── settings/          # 系统设置
│   │   └── email/             # 邮件
│   ├── contexts/              # 全局状态（Auth, Language, Notification, Sales）
│   ├── services/              # API 调用层（api.ts 核心）
│   ├── utils/                 # 工具函数、国际化 locale 文件
│   ├── types/                 # TypeScript 类型定义
│   ├── styles/                # 设计令牌、全局样式
│   ├── lib/                   # queryClient
│   ├── App.tsx                # 路由与权限
│   └── index.tsx              # 入口
│
├── server/                    # 后端 API (~535 源文件)
│   ├── modules/               # 业务模块 (Controller + Service + Routes)
│   │   ├── customers/         # 客户
│   │   ├── agencies/          # 代理商
│   │   ├── contacts/          # 联系人
│   │   ├── orders/            # 订单
│   │   ├── projects/          # 销售项目
│   │   ├── rd_projects/       # 研发项目
│   │   ├── tickets/           # 工单
│   │   ├── requirements/      # 需求
│   │   ├── recruitment/       # 招聘
│   │   ├── hr/                # 人力资源
│   │   ├── hrm/               # HRM 工作流
│   │   ├── expenses/          # 费用
│   │   ├── expense_reports/   # 报销
│   │   ├── invoices/          # 发票
│   │   ├── finance_employee_loans/ # 员工借款与冲销
│   │   ├── product_features/  # 产品功能
│   │   ├── product_roadmaps/  # 产品路线图
│   │   ├── qa/                # QA
│   │   ├── knowledge/         # 知识库
│   │   ├── forum/             # 论坛
│   │   ├── bpm/               # BPM
│   │   ├── licenses/          # 许可证
│   │   ├── settings/          # 设置
│   │   ├── teams/             # 团队
│   │   ├── roles/             # 角色
│   │   ├── members/           # 成员
│   │   ├── notifications/     # 通知
│   │   ├── audit/             # 审计
│   │   ├── email/             # 邮件
│   │   ├── costs/             # 成本
│   │   ├── price_rules/       # 价格规则
│   │   ├── reports/           # 报表
│   │   ├── todos/             # 待办
│   │   ├── announcements/     # 公告
│   │   ├── brainstorm/        # 头脑风暴
│   │   ├── release_history/   # 发布历史
│   │   └── metadata/          # 元数据
│   ├── routes/                # 独立路由（auth, upload, AI 模型等）
│   ├── services/              # 共享服务（AI 工具、邮件监控等）
│   ├── middleware/            # 错误处理
│   ├── migrations/            # Knex 迁移 (~160)
│   ├── database-schema-versions/ # SQL 基线 (init_v1~v5)
│   ├── prisma/schema.prisma   # Prisma 数据模型
│   ├── tests/                 # 集成 + 单元测试
│   ├── utils/                 # 日志、加密、Prisma/Knex 客户端
│   ├── db.js                  # MySQL 连接池
│   ├── index.js               # Express 入口
│   └── knexfile.js            # Knex 配置
│
├── dsphere-cli/               # Electron + Playwright QA 运行器
├── website/                   # 官网静态资源
├── documents/                 # 项目文档
├── iterations/                # 迭代规划文档
└── .cursor/ .qoder/ .trae/    # AI 工具配置
```

---

## 4. 架构总览

```
┌─────────────────────────────────────────────────────────────────┐
│                     DSphere Internal (Monorepo)                 │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────────────┐   HTTP /api 代理   ┌───────────────────┐ │
│  │    client/        │ ────────────────► │     server/        │ │
│  │  Vite + React 19  │                   │  Express + Prisma  │ │
│  │  Port: 5173       │                   │  Port: 8443        │ │
│  └────────┬─────────┘                   └─────────┬─────────┘ │
│           │                                       │             │
│           │ Electron 内嵌                         │ Prisma/Knex │
│           ▼                                       ▼             │
│  ┌──────────────────┐                   ┌───────────────────┐  │
│  │  dsphere-cli      │  POST /api/qa/*  │    MySQL 8.0       │  │
│  │  (Playwright QA)  │ ───────────────► │    (Docker)        │  │
│  └──────────────────┘                   └───────────────────┘  │
│                                                                 │
│  外部集成：                                                      │
│  ├── AI: DeepSeek / ChatGPT / 通义 / 豆包 (OpenAI SDK)          │
│  ├── 存储: 阿里云 OSS                                           │
│  ├── 邮件: SMTP (飞书) + IMAP (招聘/客户注册监控)                 │
│  └── PDF: pdfkit / mammoth / pdf-parse                          │
└─────────────────────────────────────────────────────────────────┘
```

### 数据层三通道

| 通道 | 文件 | 用途 |
|------|------|------|
| mysql2 连接池 | `server/db.js` | 多数业务模块的 CRUD |
| Knex | `server/utils/db.js` | 迁移管理 + 部分业务查询 |
| Prisma | `server/utils/prisma.js` | 知识库、邮件监控等新模块 |

### 认证方式

前端登录成功后，在后续请求头中附带 `x-user-id`、`x-user-name`、`x-user-role`，后端直接信任（Header Trust 模式）。

登录方式：
- **OTP 登录**: 邮件 6 位验证码
- **密码登录**: SHA256 + salt

---

## 5. 后端架构 (server/)

### 5.1 入口 (index.js)

中间件栈（按顺序）：
1. `cors()`
2. `express.json` / `express.urlencoded`（50MB limit）
3. Header 解码（`x-user-name`, `x-user-role`）
4. `requestLogger`（请求日志 + x-request-id + 慢请求告警）
5. 静态资源（`/uploads`）
6. 业务路由
7. `errorHandler`（全局错误处理）

启动时逻辑：
- `startCronJobs()` — 定时任务
- `startRecruitmentMailMonitor()` — 招聘邮件监控（IMAP）
- `startCustomerRegistrationMonitor()` — 客户注册邮件监控（IMAP + AI 提取）

### 5.2 模块模式

```
Route Handler → Controller → Service → DB (pool / knex / prisma)
```

每个业务模块通常包含：
- `*.routes.js` — 路由定义
- `*.controller.js` — 请求处理、参数校验
- `*.service.js` — 业务逻辑（部分模块）
- `*.acl.js` — 权限控制（HR、HRM、Forum 等）
- `*.formatter.js` — 数据格式化（部分模块）

### 5.3 定时任务

| 时间 | 任务 | 说明 |
|------|------|------|
| 每天 08:00 | 订单到期提醒 | 检查 `orders.end_date`，60/30 天内发通知 |
| 每天 09:00 | RD 任务 SLA 提醒 | `notifyTaskDeadlineRisks()` |
| 每周一 09:30 | 项目周报 | `notifyWeeklyProjectDigest()` |

### 5.4 共享服务

| 服务 | 说明 |
|------|------|
| `invoiceParser.js` | 发票解析（图片/PDF → AI 提取） |
| `aiTools.js` | AI 工具函数 |
| `ai_tools/auditTools.js` | 审计 AI |
| `ai_tools/rdProjectTools.js` | RD 项目 AI |
| `ai_tools/ticketTools.js` | 工单 AI |
| `ai_tools/customerTools.js` | 客户 AI |
| `ai_tools/salesTools.js` | 销售 AI |
| `customerRegistrationMonitor.js` | 客户注册邮件监控 |

---

## 6. 前端架构 (client/)

### 6.1 Provider 层级

```
QueryClientProvider → Router → AuthProvider → LanguageProvider → NotificationProvider → App
```

路由模式：浏览器环境用 `BrowserRouter`，`file://` 协议（Electron）用 `HashRouter`。

### 6.2 全局状态

| Context | 职责 |
|---------|------|
| AuthContext | 用户登录态、60s 定时刷新、localStorage 持久化 |
| LanguageContext | 中英切换、`t()` 翻译函数 |
| NotificationContext | 全局 Toast 通知 |
| SalesContext | 客户/订单/报价缓存 |

### 6.3 页面路由

| 路径 | 组件 | 权限 |
|------|------|------|
| `/home` | Home | - |
| `/dashboard` | Dashboard | DASHBOARD |
| `/customers` | CustomerList | LIST / AGENCY |
| `/customers/:id` | CustomerDetail | LIST / AGENCY |
| `/members` | MemberList | MEMBERS |
| `/sales/quotes` | QuoteList | SALES |
| `/sales/orders` | OrderList | SALES |
| `/sales/dun` | DunPaymentList | SALES |
| `/salesprojects` | ProjectList | PROJECTS |
| `/salesprojects/:id` | ProjectDetail | PROJECTS |
| `/rdprojects/*` | RDProjectList | RD_PROJECTS |
| `/tickets` | TicketList | TICKETS |
| `/tickets/:id` | TicketDetailPage | TICKETS |
| `/tasks/*` | TaskPage | TASKS |
| `/product/*` | ProductRoadmapList | PRODUCT_ROADMAP |
| `/costcontrol` | CostControl | COST_CONTROL |
| `/expense/*` | ExpenseManagement | EXPENSE_CLAIM |
| `/recruitment/*` | RecruitmentPage | RECRUITMENT |
| `/hr` | HRManagement | HR |
| `/hr/okr` | OKRManagement | HR_OKR |
| `/settings` | SettingsPage | SETTINGS |
| `/technical-center` | TechnicalCenterPage | TECHNICAL_CENTER |
| `/bpm/*` | BpmManagement | Admin |
| `/qa` | QAPage | QA / PRODUCT_ROADMAP |
| `/profile` | UserProfile | - |
| `/audit` | AuditLogList | AUDIT |
| `/license` | LicenseManagement | LICENSE |
| `/knowledge` | CustomerqaList | KNOWLEDGE |
| `/forum` | ForumPage | FORUM / KNOWLEDGE |

### 6.4 API 服务层

`services/api.ts` 导出 `ApiService` 单例，统一封装 fetch，覆盖 **300+ API 方法**，按业务分组：

- 客户: `getCustomers`, `createCustomer`, `getCustomerDirectory` 等
- 订单/报价: `getOrders`, `createQuote`, `downloadQuotePdf` 等
- 项目: `getProjects`, `createProject`, `getDeploymentHistories` 等
- RD: `getRDProjects`, `getRDTasks`, `createIteration` 等
- 工单: `getTickets`, `createTicket`, `updateTicketStatus` 等
- 招聘: `getJobPostings`, `getCandidates`, `createInterview` 等
- HR: `getHRSickLeave`, `getHRMySalary` 等
- 费用: `getExpenseClaims`, `submitExpenseReport` 等
- QA: `getQATestCases`, `createQAInventory`, `dispatchQARdtaskJob` 等
- 知识库: `getKnowledgeEntries`, `createKnowledgeEntry` 等
- 产品: `getProductRoadmaps`, `getProductRequirements`, `getPRDDocuments` 等
- AI: `sendAiChat`, `getAiConfigs`, `setActiveAiConfig` 等
- 系统: `getSettings`, `getSystemSettings`, `uploadFile` 等

### 6.5 国际化

自建方案，`utils/translations.ts` 聚合 `utils/locales/` 下 40+ 模块文件，支持 `en` / `zh`。

### 6.6 通用 UI 控件 (uicontrols/)

~50 个共享控件：`MemberSingleSelect`, `CustomerContactMultiSelect`, `StandardMainPage`, `StandardDrawer`, `RichTextEditor`, `DatePicker`, `ConfirmDialog`, `StatusBadge`, `FilterChipBar`, `TabSelector` 等。

---

## 7. 数据模型

### 7.1 总览

Prisma Schema 共定义 **116 个 Model**，**48 个 Enum**，分布在 12 个业务领域。

### 7.2 业务领域分组

| 领域 | 核心 Model | 数量 |
|------|-----------|------|
| **CRM** | customers, agencies, contacts, interactions, customer_follow_ups, customer_addresses | 14 |
| **销售** | quotes, quote_items, orders, price_rules, product_features | 5 |
| **销售项目** | projects, project_events, project_checklists, meeting_minutes, deployment_histories, todos | 12 |
| **研发** | rd_projects, rd_tasks, rd_task_followups, rd_code_reviews, product_iterations | 5 |
| **工单** | tickets, ticket_comments, ticket_attachments, ticket_events, ticket_watchers, ticket_requirements | 6 |
| **招聘** | job_postings, candidates, interviews, interview_feedback, candidate_evaluations | 6 |
| **HR/OKR** | users, teams, employee_labor_contracts, hr_okr_objectives, hr_okr_key_results | 7 |
| **财务** | expense_claims, expense_reports, invoices, employee_loan_advances, employee_loan_writeoffs, bank_accounts | 10 |
| **QA** | qa_test_cases, qa_test_inventories, qa_test_runs, qa_test_environments | 9 |
| **产品** | product_lines, product_roadmaps, product_requirements, prd_documents, release_history, brainstorm_ideas | 12 |
| **知识库** | knowledge_entries, knowledge_categories, knowledge_tags, knowledge_versions | 8 |
| **BPM** | bpm_workflow_definitions, bpm_instances, bpm_instance_tasks | 6 |
| **许可证** | license_resource_versions, license_records, license_presets | 3 |
| **系统** | users, roles, teams, audit_logs, notifications, announcements, system_settings, ai_model_configs | 15 |

### 7.3 核心关系

```
agencies ──1:N──► customers ──1:N──┬── contacts
                                   ├── orders
                                   ├── quotes
                                   ├── projects ──1:N──┬── meeting_minutes
                                   │                   ├── deployment_histories
                                   │                   ├── project_requirements
                                   │                   └── todos
                                   ├── tickets ──1:N──┬── ticket_comments
                                   │                  ├── ticket_attachments
                                   │                  └── ticket_requirements
                                   └── knowledge_entry_customers

users ──1:N──┬── rd_tasks ──1:N── rd_task_followups
             ├── tickets
             ├── expense_claims ──N:1── expense_reports
             ├── hr_okr_objectives ──1:N── hr_okr_key_results
             └── qa_test_cases

rd_projects ──1:N── rd_tasks
product_lines ──1:N── product_roadmaps
bpm_workflow_definitions ──1:N── bpm_instances ──1:N── bpm_instance_tasks
```

---

## 8. API 路由表

### 核心 API 前缀

| 前缀 | 模块 | 说明 |
|------|------|------|
| `/api/auth` | routes/auth.js | 登录、注册、用户信息 |
| `/api/customers` | modules/customers | 客户 CRUD、跟进、联系人 |
| `/api/agencies` | modules/agencies | 代理商及联系人 |
| `/api/contacts` | modules/contacts | 联系人 |
| `/api/orders` | modules/orders | 订单 |
| `/api/quotes` | modules/orders | 报价 |
| `/api/projects` | modules/projects | 销售项目、部署、文档、POC |
| `/api/rd-projects` | modules/rd_projects | 研发项目 |
| `/api/rd-tasks` | modules/rd_projects | 研发任务 |
| `/api/product-iterations` | modules/rd_projects | 产品迭代 |
| `/api/rd-code-reviews` | modules/rd_projects | 代码评审 |
| `/api/tickets` | modules/tickets | 工单 |
| `/api/ticket-comments` | modules/tickets | 工单评论 |
| `/api/ticket-attachments` | modules/tickets | 工单附件 |
| `/api/ticket-requirements` | modules/tickets | 工单需求 |
| `/api/customer-requirements` | modules/customerRequirements | 客户需求 |
| `/api/product-features` | modules/product_features | 产品功能 |
| `/api/price-rules` | modules/price_rules | 价格规则 |
| `/api/product-roadmaps` | modules/product_roadmaps | 产品路线图 |
| `/api/product-lines` | modules/product_roadmaps | 产品线 |
| `/api/product-requirements` | modules/product_roadmaps | 产品需求 |
| `/api/prd-documents` | modules/product_roadmaps | PRD 文档 |
| `/api/release-history` | modules/release_history | 发布历史 |
| `/api/brainstorm` | modules/brainstorm | 头脑风暴 |
| `/api/recruitment` | modules/recruitment | 招聘 |
| `/api/hr` | modules/hr | 人力资源 |
| `/api/hrm` | modules/hrm | HRM 工作流 |
| `/api/expenses` | modules/expenses | 费用 |
| `/api/expense-reports` | modules/expense_reports | 报销 |
| `/api/invoices` | modules/invoices | 发票 |
| `/api/finance/employee-loans` | modules/finance_employee_loans | 员工借款与冲销 |
| `/api/costs` | modules/costs | 成本分析 |
| `/api/qa` | modules/qa | QA 测试 |
| `/api/knowledge` | modules/knowledge | 知识库 |
| `/api/forum` | modules/forum | 论坛 |
| `/api/bpm` | modules/bpm | BPM 工作流 |
| `/api/license` | modules/licenses | 许可证 |
| `/api/members` | modules/members | 成员 |
| `/api/roles` | modules/roles | 角色 |
| `/api/teams` | modules/teams | 团队 |
| `/api/todos` | modules/todos | 待办 |
| `/api/notifications` | modules/notifications | 通知 |
| `/api/announcements` | modules/announcements | 公告 |
| `/api/audit` | modules/audit | 审计日志 |
| `/api/settings` | modules/settings | 系统设置 |
| `/api/email` | modules/email | 邮件 |
| `/api/reports` | modules/reports | 工作报表 |
| `/api/upload` | routes/upload.js | 文件上传（OSS） |
| `/api/oss` | routes/oss_proxy.js | OSS 文件代理 |
| `/api/ai-config` | routes/ai_config.js | AI 模型配置 |
| `/api/ai` | routes/ai_chat.js | AI 聊天 |
| `/api/ai/deepseek` | routes/ai_models/deepseek.js | DeepSeek |
| `/api/ai/chatgpt` | routes/ai_models/chatgpt.js | ChatGPT |
| `/api/ai/tongyi` | routes/ai_models/tongyi.js | 通义千问 |
| `/api/ai/doubao` | routes/ai_models/doubao.js | 豆包 |
| `/api/logs` | routes/logs.js | 前端日志 |

---

## 9. 业务模块详解

### 9.1 CRM 客户管理

- **客户生命周期**: New → Active → Prospect → Churned / InActive
- **渠道**: 直销 (Direct Selling) / 代理 (Agency Factor)
- **代理商层级**: Diamond / Gold / Silver / Personal
- **联系人**: 支持多联系人，关联互动记录
- **跟进**: 类型化跟进记录
- **银行账户**: 客户级 + 企业级银行信息

### 9.2 销售与报价

- **报价流程**: Draft → Review → Approved → Sent → Accepted / Rejected
- **价格规则**: 代理商折扣 / 阶梯定价 / 一次性
- **订单**: 关联客户、跟踪收款进度
- **催款**: 独立催款管理页面
- **PDF 导出**: 服务端生成报价 PDF

### 9.3 项目管理

- **项目状态**: Planning → In Progress → Completed / On Hold
- **POC 阶段**: 产品介绍 → 用户导入 → 部署 → 评估 → 商务讨论
- **商务阶段**: 提案 → 报价 → 签约 → 合同 → 关闭
- **部署管理**: 资源、环境（客户 IDC / DSphere 云）、版本历史
- **文档**: 合同、方案、技术文档、报告等多类型
- **日程**: 会议、里程碑、截止日、部署、其他
- **检查清单**: 部署模式（SaaS / Semi-SaaS / On-Premises）、交付检查
- **会议纪要**: 项目级会议记录

### 9.4 研发管理

- **RD 任务状态**: New → Under PRD → Done PRD → Developing → Developed → Ready for Testing → Testing → Tested → Online → Deployed → Closed
- **优先级**: Low / Medium / High / Critical
- **迭代**: 按时间区间管理任务集合
- **代码评审**: 编码者/评审者、状态追踪
- **跟进**: 任务级跟进记录
- **星标**: 个人关注任务标记

### 9.5 工单系统

- **工单状态**: Open → In Progress → Pending Customer → Resolved → Closed
- **优先级**: Low / Medium / High / Urgent
- **评论**: 用户讨论
- **附件**: 文件上传
- **观察者**: 订阅工单变更
- **需求关联**: 工单 → 客户需求 / 产品需求
- **AI**: 工单自动分析

### 9.6 产品路线图

- **路线图**: 关联产品线、负责人
- **产品需求**: 来源标记（销售项目 / 工单 / 内部）
- **PRD**: 文档管理、AI 风险评估
- **发布历史**: 版本管理、发布文档
- **头脑风暴**: 创意提交与投票
- **日历视图**: 按时间线查看路线图

### 9.7 QA 测试

- **测试用例**: 用例编写、步骤管理
- **测试清单**: 关联多个测试用例
- **自动化**: AI 生成 Playwright 脚本
- **Runner**: dsphere-cli 拉取任务、本地执行、结果回传
- **环境管理**: 测试环境、账号管理
- **测试运行**: 运行记录、制品管理

### 9.8 HR 与 OKR

- **员工档案**: 基本信息、教育、劳动合同、银行账户、紧急联系人
- **薪酬**: 基本薪资、薪酬记录、PDF 导出
- **病假**: 申请、审批
- **OKR**: 公司/团队/个人三级，目标 + 关键结果，进度跟踪

### 9.9 BPM 工作流

- **流程设计**: 可视化 Canvas 设计器
- **节点配置**: 审批节点、条件分支
- **绑定**: 流程绑定到业务实体
- **运行时**: 发起、审批、驳回
- **模拟**: 流程模拟测试

---

## 10. 基础设施与运维

### 10.1 数据库迁移

三件套同步机制：
1. `server/migrations/*.js` — Knex 迁移文件（~160 个）
2. `server/database-schema-versions/init_v5.sql` — SQL 基线快照
3. `server/prisma/schema.prisma` — Prisma 模型定义

命令：
```bash
cd server
npm run migrate              # 执行迁移
npm run prisma:generate      # 生成 Prisma Client
npm run test:migrate         # 测试环境迁移
```

### 10.2 Docker

```bash
# 开发 MySQL
cd server && docker-compose -f docker-compose-dev.yml up -d

# 测试 MySQL
cd server && docker-compose -f docker-compose.test.yml up -d
```

### 10.3 启动

```bash
# 后端
cd server && npm run dev     # nodemon，端口 8443

# 前端
cd client && npm run dev     # Vite，端口 5173，/api 代理到 8443
```

### 10.4 测试

```bash
cd server
npm run test:full            # 完整流程：启动测试 DB → 迁移 → Jest → 关闭
npm test                     # 仅跑 Jest
npm run test:coverage        # 覆盖率
```

### 10.5 部署

### 10.6 环境变量

| 变量 | 说明 | 必需 |
|------|------|------|
| `DATABASE_URL` | Prisma 连接串 | 是 |
| `DB_HOST` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | Knex/mysql2 连接 | 是 |
| `ENCRYPTION_KEY` | 32 字节 hex，数据加密 | 是 |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | 邮件发送 | 否 |
| `LOG_TO_CONSOLE` | 日志输出到控制台 | 否 |
| `PROJECT_WEEKLY_DIGEST_ENABLED` | 项目周报开关 | 否 |
| `VITE_API_PORT` | 前端代理目标端口 | 否（默认 8443） |
