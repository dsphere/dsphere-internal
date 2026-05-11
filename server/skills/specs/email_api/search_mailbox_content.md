# search_mailbox_content

## Endpoint

`GET /api/email/emails`

## Permission

- API module permission: `EMAIL:READ`.

## Purpose

Search mailbox messages by keyword and return scoped, paginated matches for the current tenant user.

## Usage Guidance

- Use `query` as the primary full-text keyword.
- Narrow by `folderPath` when user asks to search a specific folder.
- Keep `pageSize` conservative to avoid noisy responses.

## ToolSchema

```json
{
  "name": "email.search_mailbox_content",
  "description": "Search mailbox content by keyword for the current user and tenant.",
  "parameters": {
    "type": "object",
    "properties": {
      "query": {
        "type": "string",
        "description": "Keyword to search in subject, sender, recipients, snippet, and body."
      },
      "folderPath": {
        "type": "string",
        "description": "Optional folder path (e.g. INBOX, SENT)."
      },
      "page": {
        "type": "number",
        "description": "Page number, minimum 1."
      },
      "pageSize": {
        "type": "number",
        "description": "Page size, recommended 1-50."
      }
    },
    "required": [
      "query"
    ]
  },
  "route": {
    "method": "GET",
    "path": "/api/email/emails"
  },
  "permissions": [
    "EMAIL:READ"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
