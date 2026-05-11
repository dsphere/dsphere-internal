# compose_mail_draft

## Endpoint

`POST /api/email/ai/compose-draft` (skill-only logical endpoint)

## Permission

- API module permission: `EMAIL:EDIT`.

## Purpose

Generate a structured email draft (subject + body) from user intent without sending.

## Usage Guidance

- Provide `intent` with clear objective and recipient context.
- Use `tone` to control style (professional, friendly, concise).
- Include optional `language` when non-default language is required.

## ToolSchema

```json
{
  "name": "email.compose_mail_draft",
  "description": "Generate a mailbox compose draft with subject/body from intent and tone.",
  "parameters": {
    "type": "object",
    "properties": {
      "intent": {
        "type": "string",
        "description": "What this email should accomplish."
      },
      "recipientName": {
        "type": "string",
        "description": "Optional recipient display name."
      },
      "recipientEmail": {
        "type": "string",
        "description": "Optional recipient email."
      },
      "tone": {
        "type": "string",
        "description": "Desired writing style (professional, friendly, concise)."
      },
      "language": {
        "type": "string",
        "description": "Language code or language name, default English."
      },
      "keyPoints": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "Optional bullet points to include."
      }
    },
    "required": [
      "intent"
    ]
  },
  "route": {
    "method": "POST",
    "path": "/api/email/ai/compose-draft"
  },
  "permissions": [
    "EMAIL:EDIT"
  ],
  "nonDelete": true,
  "enabledForAi": true
}
```
