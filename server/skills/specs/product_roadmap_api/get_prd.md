# get_prd

## Endpoint

`GET /api/prd-documents/:id`

## Permission

- API module permission: PRODUCT_ROADMAP:READ.

## Purpose

查询单个 PRD 文档详情。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.get_prd",
  "description": "查询单个 PRD 文档详情。",
  "parameters": {
    "type": "object",
    "properties": {
      "prdId": { "type": "string" }
    },
    "required": [
      "prdId"
    ]
  },
  "route": {
    "method": "GET",
    "path": "/api/prd-documents/:id"
  },
  "permissions": [
    "PRODUCT_ROADMAP:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
