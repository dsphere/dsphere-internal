# create_feature

## Endpoint

`POST /api/product-roadmaps/:id/features`

## Permission

- API module permission: PRODUCT_ROADMAP:EDIT.

## Purpose

在路线图下创建 feature/需求。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.create_feature",
  "description": "在路线图下创建 feature/需求。",
  "parameters": {
    "type": "object",
    "properties": {
      "roadmapId": {
        "type": "string"
      },
      "requirementId": {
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
      "roadmapId",
      "name"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/product-roadmaps/:id/features"
  },
  "permissions": [
    "PRODUCT_ROADMAP:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
