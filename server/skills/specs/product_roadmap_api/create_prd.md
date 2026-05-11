# create_prd

## Endpoint

`POST /api/prd-documents`

## Permission

- API module permission: PRODUCT_ROADMAP:EDIT.

## Purpose

创建 PRD 文档。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.create_prd",
  "description": "创建 PRD 文档。",
  "parameters": {
    "type": "object",
    "properties": {
      "name": { "type": "string" },
      "filePath": { "type": "string" },
      "content": { "type": "string" },
      "version": { "type": "string" },
      "ownerId": { "type": "string" },
      "riskEvaluation": { "type": "string" },
      "status": { "type": "string" }
    },
    "required": [
      "name"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/prd-documents"
  },
  "permissions": [
    "PRODUCT_ROADMAP:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
