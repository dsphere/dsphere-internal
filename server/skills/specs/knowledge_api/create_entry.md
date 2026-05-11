# create_entry

## Endpoint

`POST /api/knowledge`

## Permission

- API module permission: KNOWLEDGE:EDIT.

## Purpose

创建知识库条目。

## Usage Guidance

- Required: title. Optional: problemDescription, solution, categoryId, productModule, severity, status, customerIds, tags.
- Tags can be created inline or referenced by tagIds.
- Returns created entry with id.

## ToolSchema

```json
{
  "name": "knowledge.create_entry",
  "description": "创建知识库条目。",
  "parameters": {
    "type": "object",
    "properties": {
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
      }
    },
    "required": ["title"]
  },
  "route": {
    "method": "POST",
    "path": "/api/knowledge"
  },
  "permissions": [
    "KNOWLEDGE:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
