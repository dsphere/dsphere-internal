# delete_mailbox_email

## Endpoint

`POST /api/email/emails/:emailId/trash`

## Permission

- API module permission: `EMAIL:EDIT`.

## Purpose

Delete an email from the mailbox view by moving it to the Trash folder for the current user.

## Usage Guidance

- Use this when user explicitly asks to delete/remove a mailbox message.
- Provide a single `emailId` from mailbox search results.
- This operation moves email to Trash and keeps a recoverable path.

## ToolSchema

```json
{
  "name": "email.delete_mailbox_email",
  "description": "Delete an email from mailbox view by moving it to Trash for the current user.",
  "parameters": {
    "type": "object",
    "properties": {
      "emailId": {
        "type": "number",
        "description": "Mailbox email ID to delete (move to Trash)."
      }
    },
    "required": [
      "emailId"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/email/emails/:emailId/trash"
  },
  "permissions": [
    "EMAIL:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
