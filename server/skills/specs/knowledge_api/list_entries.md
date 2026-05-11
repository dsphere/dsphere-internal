# list_entries

## Endpoint

`GET /api/knowledge`

## Permission

- API module permission: KNOWLEDGE:READ.

## Purpose

列出知识库条目，支持标签/分类/客户/作者筛选。

## Usage Guidance

- Use parameters aligned with the HTTP route; resolve ids from list/directory skills first when ambiguous.
- Apply filters: categoryId for category, tags for tag names, customerId for customer scoping, search for keyword match.

## ToolSchema

```json
{
  "name": "knowledge.list_entries",
  "description": "列出知识库条目，支持标签/分类/客户/作者筛选。",
  "parameters": {
    "type": "object",
    "properties": {
      "categoryId": {
        "type": "string"
      },
      "status": {
        "type": "string"
      },
      "authorId": {
        "type": "string"
      },
      "customerId": {
        "type": "string"
      },
      "tags": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "search": {
        "type": "string"
      },
      "page": {
        "type": "number"
      },
      "limit": {
        "type": "number"
      }
    },
    "required": []
  },
  "route": {
    "method": "GET",
    "path": "/api/knowledge"
  },
  "permissions": [
    "KNOWLEDGE:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
