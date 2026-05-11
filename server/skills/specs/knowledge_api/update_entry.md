# update_entry

## Endpoint

`PUT /api/knowledge/:id`

## Permission

- API module permission: KNOWLEDGE:EDIT.

## Purpose

更新知识库条目。

## Usage Guidance

- Required: entryId. Optional fields same as create.
- changeReason is recommended for audit trail.
- Returns updated entry.

## ToolSchema

```json
{
  "name": "knowledge.update_entry",
  "description": "更新知识库条目。",
  "parameters": {
    "type": "object",
    "properties": {
      "entryId": {
        "type": "string",
        "description": "知识库条目 ID"
      },
      "title": {
        "type": "string",
        "description": "条目标题"
      },
      "problemDescription": {
        "type": "string",
        "description": "问题描述"
      },
      "solution": {
        "type": "string",
        "description": "解决方案"
      },
      "categoryId": {
        "type": "string",
        "description": "分类 ID"
      },
      "productModule": {
        "type": "string",
        "description": "产品模块"
      },
      "severity": {
        "type": "string",
        "description": "严重程度"
      },
      "status": {
        "type": "string",
        "description": "状态"
      },
      "customerIds": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "关联客户 ID 列表"
      },
      "tags": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "标签名称列表"
      },
      "tagIds": {
        "type": "array",
        "items": {
          "type": "number"
        },
        "description": "标签 ID 列表"
      },
      "changeReason": {
        "type": "string",
        "description": "变更原因"
      }
    },
    "required": ["entryId"]
  },
  "route": {
    "method": "PUT",
    "path": "/api/knowledge/:id"
  },
  "permissions": [
    "KNOWLEDGE:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
