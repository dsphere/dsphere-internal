# create_email_profile

## Endpoint

`POST /api/email/configs`

## Permission

- API module permission: `EMAIL:EDIT`.

## Purpose

Create a mailbox profile for the current authenticated user under the current tenant.

## Usage Guidance

- Always provide `emailAddress`, `imapHost`, and `smtpHost`.
- Use `isDefault=true` when the newly created profile should become active immediately.
- `emailPassword` is optional. If omitted, sync/send may stay paused until password is added later.

## ToolSchema

```json
{
  "name": "email.create_email_profile",
  "description": "Create a new email profile for mailbox sync and sending.",
  "parameters": {
    "type": "object",
    "properties": {
      "profileName": {
        "type": "string",
        "description": "Profile display name shown in profile switcher."
      },
      "emailAddress": {
        "type": "string",
        "description": "Mailbox email address used for IMAP/SMTP username."
      },
      "senderName": {
        "type": "string",
        "description": "Optional sender display name."
      },
      "emailPassword": {
        "type": "string",
        "description": "Optional mailbox password; if omitted, profile is created without password."
      },
      "imapHost": {
        "type": "string",
        "description": "IMAP server host."
      },
      "imapPort": {
        "type": "number",
        "description": "IMAP server port. Default 993."
      },
      "imapTls": {
        "type": "boolean",
        "description": "Whether IMAP uses TLS. Default true."
      },
      "smtpHost": {
        "type": "string",
        "description": "SMTP server host."
      },
      "smtpPort": {
        "type": "number",
        "description": "SMTP server port. Default 465."
      },
      "smtpTls": {
        "type": "boolean",
        "description": "Whether SMTP uses TLS. Default true."
      },
      "isDefault": {
        "type": "boolean",
        "description": "Set true to make this profile the default active profile."
      }
    },
    "required": [
      "emailAddress",
      "imapHost",
      "smtpHost"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/email/configs"
  },
  "permissions": [
    "EMAIL:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
