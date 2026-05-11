export const TICKET_AUTOMATION_TAB_IDS = ['BASIC', 'MODULE_WATCHERS', 'ACCESS_DENIAL', 'SKILLS'] as const;
export type TicketAutomationTabId = (typeof TICKET_AUTOMATION_TAB_IDS)[number];

export function parseTicketAutomationTabParam(raw: string | null): TicketAutomationTabId | undefined {
  const s = String(raw || '').trim();
  return TICKET_AUTOMATION_TAB_IDS.includes(s as TicketAutomationTabId) ? (s as TicketAutomationTabId) : undefined;
}
