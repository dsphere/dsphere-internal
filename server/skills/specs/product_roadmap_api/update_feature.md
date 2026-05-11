# update_feature

## Endpoint

`PUT /api/product-roadmaps/features/:featureId`

## Permission

- API module permission: PRODUCT_ROADMAP:EDIT.

## Purpose

更新 feature/需求。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.update_feature",
  "description": "更新 feature/需求。",
  "parameters": {
    "type": "object",
    "properties": {
      "featureId": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "priority": {
        "type": "string"
      },
      "targetDate": {
        "type": "string"
      }
    },
    "required": [
      "featureId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/product-roadmaps/features/:featureId"
  },
  "permissions": [
    "PRODUCT_ROADMAP:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
