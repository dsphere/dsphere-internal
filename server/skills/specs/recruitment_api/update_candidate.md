# update_candidate

## Endpoint

`PUT /api/recruitment/candidates/:id`

## Permission

- API module permission: RECRUITMENT:EDIT.

## Purpose

更新候选人。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "recruitment.update_candidate",
  "description": "更新候选人。",
  "parameters": {
    "type": "object",
    "properties": {
      "candidateId": {
        "type": "number"
      },
      "name": {
        "type": "string"
      },
      "email": {
        "type": "string"
      },
      "phone": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "skills": {
        "type": "string"
      },
      "notes": {
        "type": "string"
      },
      "owner_id": {
        "type": "string"
      }
    },
    "required": [
      "candidateId"
    ]
  },
  "route": {
    "method": "PUT",
    "path": "/api/recruitment/candidates/:id"
  },
  "permissions": [
    "RECRUITMENT:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
