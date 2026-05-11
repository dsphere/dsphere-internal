# dispatch_rdtask_job

## Endpoint

`POST /api/dspherecli/rdtask-jobs`

## Permission

- API module permission: QA:EDIT, PRODUCT_ROADMAP:EDIT.

## Purpose

向桌面 Runner 队列投递 RDTASK 作业文件（需 API_QA_EDIT 或 API_PRODUCT_ROADMAP_EDIT，与 Technical/QA 能力一致）。用于「下发给本机 Runner 的编码任务」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "runner.dispatch_rdtask_job",
  "description": "向桌面 Runner 队列投递 RDTASK 作业文件（需 API_QA_EDIT 或 API_PRODUCT_ROADMAP_EDIT，与 Technical/QA 能力一致）。用于「下发给本机 Runner 的编码任务」。",
  "parameters": {
    "type": "object",
    "properties": {
      "title": {
        "type": "string",
        "description": "作业标题（必填）"
      },
      "id": {
        "type": "string",
        "description": "可选，作业/任务标识"
      },
      "description": {
        "type": "string"
      },
      "expectation": {
        "type": "string"
      },
      "taskCategory": {
        "type": "string"
      },
      "rdtaskStatus": {
        "type": "string"
      },
      "priority": {
        "type": "string"
      },
      "productLine": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          }
        },
        "description": "产品线 id/name"
      },
      "requirements": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "acceptanceCriteria": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "constraints": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "aiCodingInstruction": {
        "type": "string",
        "description": "可选，直接指定 AI 编码说明（否则可能由需求文本生成）"
      }
    },
    "required": [
      "title"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/dspherecli/rdtask-jobs"
  },
  "permissions": [
    "QA:EDIT",
    "PRODUCT_ROADMAP:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
