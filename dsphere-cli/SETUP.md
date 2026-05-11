# DSphere CLI 本地开发与配置指南

## 一、项目概述

`dsphere-cli` 是 DSphere 的 Agentic Desktop Computer-Use AI Agent CLI，允许 AI 像人类一样控制电脑桌面。技术路径结合了感知 → 推理 → 行动 → 记忆 → 反馈循环。

### 核心架构

```
            User
             │
             ▼
       Agent Controller
             │
    ┌────────┴─────────┐
    ▼                  ▼
   Task Planner     Memory Engine
        │                  │
        ▼                  ▼
   Perception Layer   Vector Database
        │
        ▼
   Action Generator
        │
        ▼
   Execution Engine
        │
        ▼
   Computer Environment
```

---

## 二、dsphere-cli 启动方法

### 2.1 环境准备

- **Node.js**: 20+ (推荐 Node 22)
- **Python**: 3.x (用于 computer-use 功能)
- **后端服务**: 需运行并可访问

### 2.2 安装步骤

#### 1. 安装 npm 依赖

```bash
cd dsphere-cli
npm install
```

#### 2. 构建项目（安装 Python 依赖）

```bash
npm run build
```

> `npm run build` 会执行：
> - `npm install` 安装 Node.js 依赖
> - 创建 Python 虚拟环境 `.venv`
> - 安装 Python 包：`pyautogui`、`pygetwindow`、`python-dotenv`

#### 3. 配置环境变量

```bash
cp .env.example .env
```

编辑 `.env`：

```env
RUNNER_SERVER_URL=http://127.0.0.1:8443
```

> 注意：`RUNNER_SERVER_URL` 为后端地址，需确保后端服务运行中。

#### 4. 全局安装（可选）

```bash
npm link
```

安装后可在任意目录使用 `dsphere` 命令：

```bash
which dsphere
# /opt/homebrew/bin/dsphere
```

### 2.3 启动方式

#### 开发模式（推荐，自动重启）

```bash
npm run dev
```

#### 前台运行

```bash
npm start
# 或
dsphere start --foreground
```

#### 后台 Daemon 模式

```bash
dsphere start
```

### 2.4 验证安装

```bash
dsphere doctor
dsphere help
```

---

## 三、SMTP 邮件配置

### 3.1 配置位置

文件路径：`server/.env`

### 3.2 配置内容

```env
# SMTP Email
SMTP_HOST=smtp.example.com
SMTP_PORT=465
SMTP_USER=your-smtp-user@example.com
SMTP_PASS=CHANGE_ME
SMTP_FROM_NAME=Your Product Name
SMTP_FROM_EMAIL=noreply@example.com
```

### 3.3 配置说明

| 参数 | 说明 |
|------|------|
| SMTP_HOST | SMTP 服务器地址 |
| SMTP_PORT | 端口（465 为 SSL） |
| SMTP_USER | 邮箱用户名 |
| SMTP_PASS | 邮箱密码 |
| SMTP_FROM_NAME | 发件人显示名称 |
| SMTP_FROM_EMAIL | 发件人邮箱地址 |

---

## 四、已知问题与修复

### 4.1 `scripts/build.js` import 路径错误

**问题**：构建脚本引用了已迁移的文件路径。

**修复**：编辑 `scripts/build.js`，将：

```javascript
import { runCommand, setupPythonVenv, NPM_COMMAND, PROJECT_ROOT } from '../src/setupUtils.js';
```

改为：

```javascript
import { runCommand, setupPythonVenv, NPM_COMMAND, PROJECT_ROOT } from '../src/core/setupUtils.js';
```

### 4.2 缺失 `dom-compiler/output/` 目录及文件

**问题**：缺少 `markdown.js` 和 `json.js` 文件。

**修复**：创建目录和文件。

#### 创建目录

```bash
mkdir -p src/agent/dom-compiler/output
```

#### 创建 `src/agent/dom-compiler/output/markdown.js`

```javascript
/**
 * Phase 8 — Markdown Output.
 * Converts scored + enriched block tree into LLM-friendly markdown.
 */

import { BLOCK_TYPE } from '../segmentation/blockTypes.js';

const isAggressive = (profile) => profile === 'aggressive';
const isMinimal = (profile) => profile === 'minimal';
const isNavigate = (profile) => profile === 'navigate';

function blockToMarkdown(block, depth = 0) {
    const lines = [];
    const indent = '  '.repeat(depth);

    if (!isNavigate(block.profile) && block.lowConfidence && !isMinimal(block.profile)) {
        return lines;
    }

    switch (block.type) {
        case BLOCK_TYPE.HEADING: {
            const level = Math.min(6, Math.max(1, block.depth || 1));
            if (block.content) {
                lines.push(`${'#'.repeat(level)} ${block.content.trim()}`);
            }
            break;
        }
        case BLOCK_TYPE.PARAGRAPH:
            if (block.content) {
                lines.push(block.content.trim());
            }
            break;
        case BLOCK_TYPE.LIST:
            if (Array.isArray(block.children)) {
                for (const item of block.children) {
                    if (item.type === BLOCK_TYPE.LIST_ITEM && item.content) {
                        lines.push(`${indent}- ${item.content.trim()}`);
                    }
                }
            }
            break;
        case BLOCK_TYPE.LIST_ITEM:
            if (block.content) {
                lines.push(`${indent}- ${block.content.trim()}`);
            }
            break;
        case BLOCK_TYPE.TABLE:
            if (block.metadata?.headers && Array.isArray(block.metadata.rows)) {
                const headers = block.metadata.headers.join(' | ');
                lines.push(`| ${headers} |`);
                lines.push(`|${block.metadata.headers.map(() => '---').join('|')}|`);
                for (const row of block.metadata.rows) {
                    lines.push(`| ${row.join(' | ')} |`);
                }
            }
            break;
        case BLOCK_TYPE.CARD:
        case BLOCK_TYPE.SECTION: {
            if (block.title) {
                lines.push(`### ${block.title}`);
            }
            if (block.content) {
                lines.push(block.content.trim());
            }
            break;
        }
        case BLOCK_TYPE.COLLECTION: {
            if (block.title) {
                lines.push(`## ${block.title}`);
            }
            break;
        }
        case BLOCK_TYPE.DL: {
            if (Array.isArray(block.metadata?.keyValues)) {
                for (const { key, value } of block.metadata.keyValues) {
                    lines.push(`**${key}**: ${value}`);
                }
            } else if (block.content) {
                lines.push(block.content.trim());
            }
            break;
        }
        case BLOCK_TYPE.IMAGE:
            if (block.metadata?.src) {
                const alt = block.metadata.alt || block.title || 'image';
                lines.push(`![${alt}](${block.metadata.src})`);
            }
            break;
        case BLOCK_TYPE.LINK:
            if (block.links?.[0]) {
                const link = block.links[0];
                const text = block.content || link.text || link.href;
                lines.push(`[${text}](${link.href})`);
            }
            break;
        default:
            if (block.content) {
                lines.push(block.content.trim());
            }
            break;
    }

    if (Array.isArray(block.children)) {
        for (const child of block.children) {
            const childLines = blockToMarkdown(child, depth + 1);
            lines.push(...childLines);
        }
    }

    return lines;
}

/**
 * Convert scored block tree to markdown string.
 * @param {object[]} blocks
 * @param {{ profile?: string }} [options]
 * @returns {string}
 */
export function toMarkdown(blocks, options = {}) {
    const profile = options.profile || 'balanced';
    const lines = [];

    for (const block of blocks) {
        const blockLines = blockToMarkdown(block, 0);
        lines.push(...blockLines);
    }

    if (isNavigate(profile)) {
        return lines.join('\n\n');
    }

    return lines
        .map((l) => l.trim())
        .filter((l) => l.length > 0)
        .join('\n\n');
}
```

#### 创建 `src/agent/dom-compiler/output/json.js`

```javascript
/**
 * Phase 8 — JSON Output.
 * Converts scored + enriched block tree into structured JSON.
 */

import { BLOCK_TYPE } from '../segmentation/blockTypes.js';

function blockToJson(block) {
    const result = {
        id: block.id,
        type: block.type,
        content: block.content || '',
        title: block.title || '',
        confidence: block.confidence || 0,
        selector: block.selector || null
    };

    if (block.metadata) {
        result.metadata = { ...block.metadata };
        if (result.metadata.element) delete result.metadata.element;
    }

    if (block.links && block.links.length > 0) {
        result.links = block.links.map((l) => ({
            href: l.href || '',
            text: l.text || '',
            kind: l.kind || 'unknown'
        }));
    }

    if (block.children && block.children.length > 0) {
        result.children = block.children.map(blockToJson);
    }

    return result;
}

/**
 * Convert scored block tree to structured JSON.
 * @param {object[]} blocks
 * @param {{ originalByteLength: number, cleanedByteLength: number, markdownByteLength: number }} [stats]
 * @returns {{ title: string, sections: object[], metadata: object }}
 */
export function toJson(blocks, stats = {}) {
    let blocksDetected = 0;
    let collectionsDetected = 0;

    function walkAndCount(b) {
        blocksDetected++;
        if (b.type === BLOCK_TYPE.COLLECTION) {
            collectionsDetected++;
        }
        if (Array.isArray(b.children)) {
            for (const child of b.children) {
                walkAndCount(child);
            }
        }
    }

    for (const block of blocks) {
        walkAndCount(block);
    }

    let title = '';
    for (const block of blocks) {
        if (block.type === BLOCK_TYPE.HEADING && block.depth <= 1 && block.content) {
            title = block.content.trim();
            break;
        }
    }

    const sections = blocks.map(blockToJson);

    const originalByteLength = stats.originalByteLength || 0;
    const cleanedByteLength = stats.cleanedByteLength || 0;
    const markdownByteLength = stats.markdownByteLength || 0;

    const tokensSaved = originalByteLength > 0 && markdownByteLength > 0
        ? Math.round((1 - markdownByteLength / originalByteLength) * 100)
        : 0;

    return {
        title,
        sections,
        metadata: {
            originalByteLength,
            cleanedByteLength,
            markdownByteLength,
            blocksDetected,
            collectionsDetected,
            tokensSaved
        }
    };
}
```

---

## 五、常见错误

### 5.1 `ERROR User is not signed in`

```
ERROR User is not signed in. Please run `dsphere signin` first.
```

**原因**：CLI 需要登录认证。

**解决**：

```bash
dsphere signin
# 或指定邮箱
dsphere signin --email your-email@example.com
```

### 5.2 `Duplicate entry for key 'uq_qa_runner_user_configs_user_id'`

```
ERROR Duplicate entry '6' for key 'dsphere_cli_user_configs.uq_qa_runner_user_configs_user_id'
 runner start requires signed-in user and server-side runner config.
```

#### 5.2.1 问题前因后果

**表结构演变历史**：

| 时间 | 迁移文件 | 唯一索引变化 |
|------|----------|--------------|
| 初始 | `20260301123000` | `uq_qa_runner_user_configs_user_id` — 仅 `user_id` |
| 2026-03-24 | `20260324180000` | 改为 `uq_qa_runner_user_configs_user_host_os` — `(user_id, host_os)` |
| 2026-04-17 | `20260417193000` | 表从 `qa_runner_user_configs` 重命名为 `dsphere_cli_user_configs` |

**当前代码逻辑** (`upsertRunnerConfig` 函数)：

```javascript
// 1. SELECT 检查 user_id + host_os + tenant_id 组合是否存在
const [existingRows] = await pool.query(
    `SELECT id FROM dsphere_cli_user_configs cfg
     WHERE cfg.user_id = ? AND cfg.host_os = ? AND ${whereClause} LIMIT 1`,
    [actorId, hostOs, ...tenantParams]
);

// 2. 存在则 UPDATE
if (existingRows.length > 0) {
    await pool.query(`UPDATE dsphere_cli_user_configs ...`);
} else {
    // 3. 不存在则 INSERT
    const row = withTenantId({ id, user_id, host_os, job_folder_path, ... }, tenantId);
    await pool.query(`INSERT INTO dsphere_cli_user_configs ...`);
}
```

**错误根因分析**：

错误信息中的约束名是 `uq_qa_runner_user_configs_user_id`（旧的单列约束），而非预期的 `uq_qa_runner_user_configs_user_host_os`（双列约束）。这说明**迁移 `20260324180000` 未成功执行**，数据库中的唯一约束仍是旧版本。

**可能的发生场景**：

1. 用户 6 在表中已有一条记录（如 `darwin` 系统，`tenant_id='tenantA'`）
2. CLI 再次调用 `upsertRunnerConfig`，传入相同 `user_id` 但：
   - 可能换了 `host_os`（如 `windows`）
   - 或 `tenant_id` 不同（如 `tenantB`）
3. SELECT 条件为 `user_id=6 AND host_os=windows AND tenant_id='tenantB'`
4. 由于约束是旧版 `user_id` 唯一，MySQL 先检查 `user_id=6` 是否已存在
5. 存在 → 直接报错，INSERT 失败

**INSERT 触发冲突的另一种场景**：

如果 `tenantWhere` 生成的 `WHERE` 子句与 INSERT 时 `tenant_id` 值不匹配：

```sql
-- 假设已有记录: user_id=6, host_os='darwin', tenant_id='tenantA'
-- 新请求带 tenant_id='tenantB'

SELECT id FROM dsphere_cli_user_configs
WHERE user_id=6 AND host_os='darwin' AND tenant_id='tenantB'
-- 结果: 0 行（因为 tenant_id 不匹配）

-- 但 INSERT 时带上 tenant_id='tenantB'
INSERT INTO dsphere_cli_user_configs (id, user_id, host_os, tenant_id, ...)
VALUES (..., 6, 'darwin', 'tenantB', ...)

-- 如果唯一约束只检查 (user_id, host_os)，且表中已有 user_id=6 的记录
-- 则违反唯一约束报错
```

#### 5.2.2 临时修复方案

```sql
-- 1. 查看当前 user_id=6 的所有记录
SELECT * FROM dsphere_cli_user_configs WHERE user_id = 6;

-- 2. 保留每种 host_os 的一条记录，删除其余重复记录
DELETE FROM dsphere_cli_user_configs
WHERE user_id = 6
AND id NOT IN (
    SELECT MIN(id) FROM dsphere_cli_user_configs
    WHERE user_id = 6
    GROUP BY host_os
);
```

#### 5.2.3 长期修复方案

**方案 A**：确保迁移成功执行

```bash
# 检查迁移状态，确认 20260324180000 已执行
knex migrate:list
```

**方案 B**：手动修改数据库约束

```sql
-- 确认当前约束名称
SHOW INDEX FROM dsphere_cli_user_configs WHERE Key_name LIKE '%uq_%';

-- 删除旧约束，添加新约束
ALTER TABLE dsphere_cli_user_configs
DROP INDEX uq_qa_runner_user_configs_user_id,
ADD UNIQUE INDEX uq_dsphere_cli_user_configs_user_host_os (user_id, host_os);
```

**方案 C**：修复 upsert 逻辑（推荐）

将 `INSERT ... ON DUPLICATE KEY UPDATE` 替代先 SELECT 再 UPDATE/INSERT 的方式：

```javascript
await pool.query(
    `INSERT INTO dsphere_cli_user_configs (id, user_id, host_os, job_folder_path, user_role, runner_settings_json, tenant_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
     ON DUPLICATE KEY UPDATE
       job_folder_path = VALUES(job_folder_path),
       user_role = VALUES(user_role),
       runner_settings_json = VALUES(runner_settings_json),
       updated_at = NOW()`,
    [randomUUID(), actorId, hostOs, jobFolderPath, userRole, JSON.stringify(runnerSettings), scopedTenantId]
);
```

#### 5.2.4 关键文件索引

| 文件 | 作用 |
|------|------|
| `server/migrations/20260301123000_create_qa_runner_user_configs.js` | 初始建表，单列唯一约束 |
| `server/migrations/20260324180000_qa_runner_user_configs_host_os.js` | 改为双列唯一约束 |
| `server/migrations/20260417193000_rename_runner_tables_to_dsphere_cli_names.js` | 表重命名 |
| `server/modules/dsphere_cli/runner/dspherecli.runner.service.js` | upsert 逻辑（line 702-760） |
| `server/utils/tenantScope.js` | tenantWhere / withTenantId 工具函数 |

---

## 六、快速命令参考

| 命令 | 说明 |
|------|------|
| `npm run build` | 构建项目（安装依赖） |
| `npm start` | 前台启动 |
| `npm run dev` | 开发模式（自动重启） |
| `dsphere start` | 后台启动 Daemon |
| `dsphere stop` | 停止 Daemon |
| `dsphere status` | 查看状态 |
| `dsphere signin` | 登录 |
| `dsphere doctor` | 诊断检查 |
| `dsphere help` | 帮助 |

---

## 七、相关文件路径

| 用途 | 路径 |
|------|------|
| CLI 源码 | `dsphere-cli/src/` |
| 入口文件 | `dsphere-cli/src/cli.js` |
| Runner 主逻辑 | `dsphere-cli/src/main.js` |
| 环境配置示例 | `dsphere-cli/.env.example` |
| 服务端 SMTP 配置 | `server/.env` |
| Runner 配置表 | `dsphere_cli_user_configs` |
