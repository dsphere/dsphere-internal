# get_roadmap

## Endpoint

`GET /api/product-roadmaps/:id`

## Permission

- API module permission: PRODUCT_ROADMAP:READ.

## Purpose

获取单个产品路线图详情。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.get_roadmap",
  "description": "获取单个产品路线图详情。",
  "parameters": {
    "type": "object",
    "properties": {
      "roadmapId": {
        "type": "string"
      }
    },
    "required": [
      "roadmapId"
    ]
  },
  "route": {
    "method": "GET",
    "path": "/api/product-roadmaps/:id"
  },
  "permissions": [
    "PRODUCT_ROADMAP:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
