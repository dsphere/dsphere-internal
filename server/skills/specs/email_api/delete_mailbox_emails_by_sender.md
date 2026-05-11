# delete_mailbox_emails_by_sender

## Endpoint

`POST /api/email/emails/batch-trash-by-sender` (skill-only logical endpoint)

## Permission

- API module permission: `EMAIL:EDIT`.

## Purpose

Delete mailbox emails in bulk by sender by moving matched emails to Trash for the current user.

## Usage Guidance

- Use this when user says "delete all mails from <sender>".
- Step 1 (preview): provide `senderEmail` (and optional `limit`) with `confirm=false` or omitted.
- Step 2 (confirm): call again with same `senderEmail` + same `limit` + `confirm=true` + `previewToken` from step 1.
- Strict confirmation policy: the latest user message must explicitly contain phrase `CONFIRM DELETE` when `confirm=true`.
- Preview token expires after a short window; if expired, run preview again.

## ToolSchema

```json
{
  "name": "email.delete_mailbox_emails_by_sender",
  "description": "Delete mailbox emails in bulk by sender by moving matched emails to Trash.",
  "parameters": {
    "type": "object",
    "properties": {
      "senderEmail": {
        "type": "string",
        "description": "Sender email address or unique sender text fragment to match."
      },
      "limit": {
        "type": "number",
        "description": "Maximum number of emails to process. Default 100, max 200."
      },
      "confirm": {
        "type": "boolean",
        "description": "Whether to execute deletion. Default false for preview."
      },
      "previewToken": {
        "type": "string",
        "description": "Required when confirm=true. Token returned by preview step."
      }
    },
    "required": [
      "senderEmail"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/email/emails/batch-trash-by-sender"
  },
  "permissions": [
    "EMAIL:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
