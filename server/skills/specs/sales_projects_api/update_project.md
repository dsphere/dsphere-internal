# update_project

## Endpoint

`PUT /api/projects/:id`

## Permission

- API module permission: PROJECTS:EDIT.

## Purpose

更新销售项目。用于「修改销售项目状态/成员/阶段」。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "sales_projects.update_project",
  "description": "更新销售项目。用于「修改销售项目状态/成员/阶段」。",
  "parameters": {
    "type": "object",
    "properties": {
      "projectId": {
        "type": "string"
      },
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
      "projectId",
      "customerId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/projects/:id"
  },
  "permissions": [
    "PROJECTS:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
