# get_candidate

## Endpoint

`GET /api/recruitment/candidates/:id`

## Permission

- API module permission: RECRUITMENT:READ.

## Purpose

获取候选人详情。

## Usage Guidance

- Use parameters aligned with the HTTP route and skill handler; resolve ids from list/directory skills first when ambiguous.

## ToolSchema

```json
{
  "name": "recruitment.get_candidate",
  "description": "获取候选人详情。",
  "parameters": {
    "type": "object",
    "properties": {
      "candidateId": {
        "type": "number"
      }
    },
    "required": [
      "candidateId"
    ]
  },
  "route": {
    "method": "GET",
    "path": "/api/recruitment/candidates/:id"
  },
  "permissions": [
    "RECRUITMENT:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
