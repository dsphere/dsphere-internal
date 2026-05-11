# update_roadmap

## Endpoint

`PUT /api/product-roadmaps/:id`

## Permission

- API module permission: PRODUCT_ROADMAP:EDIT.

## Purpose

更新产品路线图。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.update_roadmap",
  "description": "更新产品路线图。",
  "parameters": {
    "type": "object",
    "properties": {
      "roadmapId": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "version": {
        "type": "string"
      },
      "productLineId": {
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
      "startDate": {
        "type": "string"
      },
      "endDate": {
        "type": "string"
      },
      "ownerId": {
        "type": "string"
      },
      "engineerOwnerId": {
        "type": "string"
      },
      "projectOwnerId": {
        "type": "string"
      },
      "tags": {
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    },
    "required": [
      "roadmapId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/product-roadmaps/:id"
  },
  "permissions": [
    "PRODUCT_ROADMAP:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
