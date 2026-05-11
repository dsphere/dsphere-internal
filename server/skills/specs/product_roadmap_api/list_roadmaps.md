# list_roadmaps

## Endpoint

`GET /api/product-roadmaps`

## Permission

- API module permission: PRODUCT_ROADMAP:READ.

## Purpose

列出产品路线图。用于「路线图列表/按状态查路线图」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.list_roadmaps",
  "description": "列出产品路线图。用于「路线图列表/按状态查路线图」。",
  "parameters": {
    "type": "object",
    "properties": {
      "status": {
        "type": "string"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/product-roadmaps"
  },
  "permissions": [
    "PRODUCT_ROADMAP:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
