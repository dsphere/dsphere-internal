# list_prds

## Endpoint

`GET /api/prd-documents`

## Permission

- API module permission: PRODUCT_ROADMAP:READ.

## Purpose

列出 PRD 文档；支持分页查询和关键词搜索。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.list_prds",
  "description": "列出 PRD 文档；支持分页查询和关键词搜索。",
  "parameters": {
    "type": "object",
    "properties": {
      "q": { "type": "string" },
      "page": { "type": "number", "description": "可选；需与 limit 同时使用" },
      "limit": { "type": "number", "description": "可选；只允许 10/20/50/100" }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/prd-documents"
  },
  "permissions": [
    "PRODUCT_ROADMAP:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
