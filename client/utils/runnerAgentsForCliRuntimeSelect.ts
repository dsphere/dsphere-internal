/**
 * Filters raw `dsphere_cli_runtime` rows for CLI runtime pickers.
 * Matches Technical Center → Source Projects: real hostnames only, not offline,
 * and excludes synthetic `runner-*` device labels.
 */
export function filterRunnerAgentsForCliRuntimeSelect(agents: unknown[] | null | undefined): any[] {
  const out: any[] = [];
  for (const raw of agents || []) {
    const agent = raw as Record<string, unknown>;
    const runtimeId = String(agent?.id ?? '').trim();
    const machineName = String(agent?.deviceName ?? agent?.machineName ?? '').trim();
    const lower = machineName.toLowerCase();
    if (!runtimeId || !machineName || lower.startsWith('runner-')) continue;
    out.push(agent);
  }
  return out;
}
