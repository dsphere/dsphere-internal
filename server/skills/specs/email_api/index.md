# Email API Specs

This directory stores machine-readable specs for mailbox skills used by AI assistant flows.

## Base

- `/api/email`

## AI Enabled Skills

- `email.search_mailbox_content`
- `email.compose_mail_draft`
- `email.create_email_profile`
- `email.delete_mailbox_email`
- `email.delete_mailbox_emails_by_sender`

## Planning Guidance

- For search tasks, call `email.search_mailbox_content` first and provide a concise summary with concrete message matches.
- Keep compose drafts safe: produce a clear subject, a concise body, and do not send automatically.
- When user asks to send immediately, ask for explicit confirmation before executing any send operation.
- When user asks to add/connect mailbox credentials, call `email.create_email_profile` with explicit IMAP/SMTP hosts and email.
- When user asks to delete an inbox message, call `email.delete_mailbox_email` to move it to Trash.
- When user asks to delete all messages from a sender, use two-step flow with `email.delete_mailbox_emails_by_sender` (preview first, then confirm with previewToken and explicit phrase `CONFIRM DELETE` in user text).
