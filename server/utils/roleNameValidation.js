/**
 * Single place for `roles.name` validation (VARCHAR(50), UTF-8).
 * Supports Latin letters, Chinese (Han) and other Unicode letters, digits,
 * spaces, `-_ .`, ASCII parentheses, and common CJK punctuation used in labels.
 * Does not use blanket `\p{P}` (would allow `@` and other symbols we reject).
 */

/** Includes Han / CJK letters via `\p{L}`, plus common Chinese label punctuation (not `\p{P}` — that would allow `@`). */
const VALID_ROLE_NAME_PATTERN =
  /^[\p{L}\p{N}\p{M}\s\-_.()\u00B7\u30FB\u3001\u3002\uFF0C\uFF08\uFF09\u300A\u300B\u3010\u3011]+$/u;

/**
 * @param {string} role
 * @returns {string} trimmed role name
 */
export function validateRoleName(role) {
  if (!role || typeof role !== 'string') {
    throw new Error('Role must be a non-empty string');
  }

  const sanitized = role.trim();

  if (sanitized.length === 0) {
    throw new Error('Role cannot be empty');
  }
  if (sanitized.length > 50) {
    throw new Error('Role name cannot exceed 50 characters');
  }

  if (!VALID_ROLE_NAME_PATTERN.test(sanitized)) {
    throw new Error(
      'Role name can only contain letters (including Chinese), numbers, spaces, hyphens, underscores, periods, and limited punctuation'
    );
  }

  return sanitized;
}
