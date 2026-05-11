const DANGEROUS_PATTERNS = [
    /\brm\s+-rf\s+\/\b/i,
    /\bsudo\s+rm\s+-rf\s+\/\b/i,
    /\bshutdown\b/i,
    /\breboot\b/i,
    /\bpoweroff\b/i,
    /\bmkfs(\.| )/i,
    /\bdd\s+if=/i,
    /\bformat\s+[a-z]:/i,
    /\brd\s+\/s\s+\/q\s+c:\\/i,
    /\bdel\s+\/s\s+\/q\s+c:\\/i,
    /\breg\s+delete\s+hkey_local_machine\\/i,
    /\breg\s+delete\s+hklm\\/i
];

export const listDangerousPatterns = () => DANGEROUS_PATTERNS.slice();

export const hasDangerousPattern = (commandText = '') => {
    const text = String(commandText || '').trim();
    if (!text) return false;
    return DANGEROUS_PATTERNS.some((pattern) => pattern.test(text));
};
