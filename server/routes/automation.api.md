# Automation API（`server/routes/automation.js`）

**挂载路径：** `/api/automation`（见 `server/index.js`）。  
**版本：** 请使用下文 **`/v1`** 路由。旧路径（`cursor-branch`、`prd-link`、`workflow-callback` 等）已移除。

本地默认后端：`http://127.0.0.1:8443`

## 路径里的 `id` 对应哪张表？

| 前缀 | 路径参数含义 |
|------|----------------|
| `/v1/product-requirements/:id` | `product_requirements.id`（产品需求主键） |
| `/v1/rd-tasks/:taskId` | `rd_tasks.id`（研发任务 UUID） |

同一 UUID 不一定在两表都存在；若把 **研发任务 id** 填进 **产品需求** 接口，会返回 **404**（`RECORD_NOT_FOUND`）。

## 鉴权

自动化 API 需要配置 `AUTOMATION_API_SECRET` 环境变量（必须设置为唯一值，不得与他人共享）。

- 请求头：`x-automation-secret: <AUTOMATION_API_SECRET>`
- 或：`Authorization: Bearer <AUTOMATION_API_SECRET>`

若未设置 `AUTOMATION_API_SECRET` 环境变量，自动化接口将被禁用。

```bash
export AUTOMATION_SECRET='<YOUR_UNIQUE_SECRET>'
export API_BASE='http://127.0.0.1:8443'
```

---

## 研发任务（RD Tasks）：三类回调 + 查询链接

### 1. 分支回传

**POST** `/api/automation/v1/rd-tasks/:taskId/branch`

| 字段 | 类型 | 必填 |
|------|------|------|
| `branch` | string | 是 |

```bash
curl -sS -X POST "$API_BASE/api/automation/v1/rd-tasks/RD_TASK_UUID/branch" \
  -H "Content-Type: application/json" \
  -H "x-automation-secret: $AUTOMATION_SECRET" \
  -d '{"branch":"feature/my-branch"}'
```

### 2. 状态回传（任务状态与/或流水线进度）

**POST** `/api/automation/v1/rd-tasks/:taskId/state`

`taskStatus` 与 `workflowProgress` **至少填一个**。

| 字段 | 说明 |
|------|------|
| `taskStatus` | 字符串，写入 `rd_tasks.status`（**VARCHAR(64)**，不再校验枚举；常用值仍可与旧版一致，如 `Developing`、`Under PRD`）。 |
| `workflowProgress` | 自由文本，写入 `rd_tasks.ai_workflow_progress`（最长 512 字符）。 |

```bash
curl -sS -X POST "$API_BASE/api/automation/v1/rd-tasks/RD_TASK_UUID/state" \
  -H "Content-Type: application/json" \
  -H "x-automation-secret: $AUTOMATION_SECRET" \
  -d '{"taskStatus":"Developing","workflowProgress":"S07 waiting for review"}'
```

### 3. 链接回传（按 **kind** 区分 PRD 与各类设计/文档）

**POST** `/api/automation/v1/rd-tasks/:taskId/link`

| 字段 | 类型 | 必填 |
|------|------|------|
| `kind` | string | 是 — 见下表 |
| `url` | string | 是 |

**标准 `kind` 取值**（也支持别名，例如 `prd` 会归一为 `PRD_DESIGN`）：

| `kind` | 含义 |
|--------|------|
| `PRD_DESIGN` | PRD 文档链接（写入 `rd_tasks.prd_link`） |
| `FRONTEND_DESIGN` | 前端设计 |
| `BACKEND_DESIGN` | 后端设计 |
| `TEST_CASE` | 测试用例 |
| `BUSINESS_FLOW` | 业务流程 |
| `DB_DESIGN` | 数据库设计 |

非 PRD 的 `kind` 会写入/更新 `rd_task_design_docs` 表（行为与旧版「设计文档」自动化一致）。

```bash
# PRD
curl -sS -X POST "$API_BASE/api/automation/v1/rd-tasks/RD_TASK_UUID/link" \
  -H "Content-Type: application/json" \
  -H "x-automation-secret: $AUTOMATION_SECRET" \
  -d '{"kind":"PRD_DESIGN","url":"https://example.feishu.cn/docx/xxx"}'

# 前端设计（示例）
curl -sS -X POST "$API_BASE/api/automation/v1/rd-tasks/RD_TASK_UUID/link" \
  -H "Content-Type: application/json" \
  -H "x-automation-secret: $AUTOMATION_SECRET" \
  -d '{"kind":"FRONTEND_DESIGN","url":"https://example.com/fe"}'
```

### 4. 查询 PRD 与设计文档链接列表

**GET** `/api/automation/v1/rd-tasks/:taskId/links`

```bash
curl -sS "$API_BASE/api/automation/v1/rd-tasks/RD_TASK_UUID/links" \
  -H "x-automation-secret: $AUTOMATION_SECRET"
```

---

## 产品需求（路线图 Product Requirements）

### 分支回传

**POST** `/api/automation/v1/product-requirements/:id/branch`

请求体：`{ "branch": "<字符串>" }`

### PRD 链接（同时会将 `prd_status` 置为 `generated`）

**POST** `/api/automation/v1/product-requirements/:id/link`

请求体：`{ "url": "<字符串>" }`

### 仅更新 PRD 状态

**POST** `/api/automation/v1/product-requirements/:id/state`

请求体：`{ "prdStatus": "<字符串>" }`

```bash
curl -sS -X POST "$API_BASE/api/automation/v1/product-requirements/REQUIREMENT_ID/branch" \
  -H "Content-Type: application/json" \
  -H "x-automation-secret: $AUTOMATION_SECRET" \
  -d '{"branch":"feature/req-branch"}'

curl -sS -X POST "$API_BASE/api/automation/v1/product-requirements/REQUIREMENT_ID/link" \
  -H "Content-Type: application/json" \
  -H "x-automation-secret: $AUTOMATION_SECRET" \
  -d '{"url":"https://example.feishu.cn/docx/xxx"}'

curl -sS -X POST "$API_BASE/api/automation/v1/product-requirements/REQUIREMENT_ID/state" \
  -H "Content-Type: application/json" \
  -H "x-automation-secret: $AUTOMATION_SECRET" \
  -d '{"prdStatus":"generated"}'
```

---

## 经前端开发服务器代理（Vite 5173）

路径不变，仅主机不同：

```bash
export WEB='http://127.0.0.1:5173'
curl -sS -X POST "$WEB/api/automation/v1/rd-tasks/RD_TASK_UUID/branch" \
  -H "Content-Type: application/json" \
  -H "x-automation-secret: $AUTOMATION_SECRET" \
  -d '{"branch":"feature/x"}'
```

---

## 与 `prod-issue-automation` 的区别

**`/api/prod-issue-automation`** 为另一套模块，**不在** `automation.js` 中定义。
