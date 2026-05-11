# create_roadmap

## Endpoint

`POST /api/product-roadmaps`

## Permission

- API module permission: PRODUCT_ROADMAP:EDIT.

## Purpose

创建产品路线图。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "product_roadmap.create_roadmap",
  "description": "创建产品路线图。",
  "parameters": {
    "type": "object",
    "properties": {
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
      "name"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/product-roadmaps"
  },
  "permissions": [
    "PRODUCT_ROADMAP:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
