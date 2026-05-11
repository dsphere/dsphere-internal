# list_requirements

## Endpoint

`GET /api/product-requirements`

## Permission

- API module permission: PRODUCT_ROADMAP:READ.

## Purpose

列出产品需求。支持分页、状态、优先级、产品线、负责人、关键词等筛选。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.list_requirements",
  "description": "列出产品需求。支持分页、状态、优先级、产品线、负责人、关键词等筛选。",
  "parameters": {
    "type": "object",
    "properties": {
      "source": { "type": "string" },
      "status": { "type": "string" },
      "statuses": { "type": "string" },
      "priority": { "type": "string" },
      "search": { "type": "string" },
      "customerId": { "type": "string" },
      "ids": { "type": "string" },
      "productLineId": { "type": "string" },
      "productManagerId": { "type": "string" },
      "productManagerName": { "type": "string" },
      "featureNames": { "type": "string" },
      "sortBy": { "type": "string" },
      "sortOrder": { "type": "string" },
      "page": { "type": "number" },
      "limit": { "type": "number" }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/product-requirements"
  },
  "permissions": [
    "PRODUCT_ROADMAP:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
