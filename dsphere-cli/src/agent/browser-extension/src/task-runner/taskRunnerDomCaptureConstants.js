/**
 * Byte budget constants for capturing page HTML/DOM sent to the server: per-frame HTML snapshots,
 * hard caps, and default main-document DOM size for planner context (unless minimal mode).
 */
export const DEFAULT_MAX_HTML_BYTES_PER_FRAME = 1_500_000;
export const HARD_MAX_HTML_BYTES_PER_FRAME = 5_000_000;
/** Main-document HTML sent on each planner step (when not using `plannerMinimalContext`). */
export const DEFAULT_PLANNER_DOM_MAX_BYTES = 400_000;
