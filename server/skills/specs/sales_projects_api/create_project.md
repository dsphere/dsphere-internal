# create_project

## Endpoint

`POST /api/projects`

## Permission

- API module permission: PROJECTS:EDIT.

## Purpose

创建销售项目。用于「创建销售项目/项目立项」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "sales_projects.create_project",
  "description": "创建销售项目。用于「创建销售项目/项目立项」。",
  "parameters": {
    "type": "object",
    "properties": {
      "customerId": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "startDate": {
        "type": "string"
      },
      "endDate": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "salesPhase": {
        "type": "string"
      },
      "deliveryStatus": {
        "type": "string"
      },
      "members": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "productLineIds": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "ownerId": {
        "type": "string"
      }
    },
    "required": [
      "customerId",
      "name"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/projects"
  },
  "permissions": [
    "PROJECTS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
