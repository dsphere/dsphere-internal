# list_features

## Endpoint

`GET /api/product-roadmaps/:id/features`

## Permission

- API module permission: PRODUCT_ROADMAP:READ.

## Purpose

列出某路线图下的 feature/需求。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.list_features",
  "description": "列出某路线图下的 feature/需求。",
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
    "path": "/api/product-roadmaps/:id/features"
  },
  "permissions": [
    "PRODUCT_ROADMAP:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
