/**
 * Optional UI label for `roles`; `roles.name` stays the stable key (especially LoggedInUser / Employee).
 * @param {unknown} val
 * @returns {string|null}
 */
export function normalizeRoleDisplayName(val) {
  if (val == null) return null;
  const s = String(val).trim();
  if (!s) return null;
  return s.slice(0, 100);
}
