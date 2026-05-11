# Tickets API Specs

This directory stores machine-readable specs for the Skills / HTTP-aligned surface.

## Base

- `/api/tickets`

## AI Enabled Skills

- `tickets.add_ticket_comment`
- `tickets.create_ticket`
- `tickets.get_my_ticket_summary`
- `tickets.get_ticket_activity`
- `tickets.get_ticket_detail`
- `tickets.list_my_sla_risks`
- `tickets.list_my_tickets`
- `tickets.search_tickets`
- `tickets.update_ticket`

## Planning Guidance

- Narrow list filters before opening ticket detail; confirm ticketId from list or search.
- For SLA questions, use tickets.list_my_sla_risks; for comments/history, use get_ticket_activity.
- For writes (create/comment/update), ensure ticket scope and use customerId and ticketId as required by each tool.
- Do not use delete-style automation; these specs are non-delete and AI-enabled only.
