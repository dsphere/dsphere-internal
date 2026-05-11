/**
 * Automation API secret for `/api/automation/*`.
 * MUST be set via AUTOMATION_API_SECRET environment variable.
 * If not set, automation endpoints are disabled.
 */
export const AUTOMATION_API_SECRET_VALUE = process.env.AUTOMATION_API_SECRET || null;

export const isAutomationEnabled = () => {
  return !!AUTOMATION_API_SECRET_VALUE;
};
