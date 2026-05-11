# update_prd

## Endpoint

`PUT /api/prd-documents/:id`

## Permission

- API module permission: PRODUCT_ROADMAP:EDIT.

## Purpose

更新 PRD 文档字段（内容、版本、负责人、状态、风险评估等）。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.update_prd",
  "description": "更新 PRD 文档字段（内容、版本、负责人、状态、风险评估等）。",
  "parameters": {
    "type": "object",
    "properties": {
      "prdId": { "type": "string" },
      "name": { "type": "string" },
      "filePath": { "type": "string" },
      "content": { "type": "string" },
      "version": { "type": "string" },
      "ownerId": { "type": "string" },
      "riskEvaluation": { "type": "string" },
      "status": { "type": "string" }
    },
    "required": [
      "prdId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/prd-documents/:id"
  },
  "permissions": [
    "PRODUCT_ROADMAP:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
