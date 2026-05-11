export const STRATEGY_ENUM_ORDER = [
  { name: 'STRATEGY_APP_DOWNLOAD_CONTROL', code: 1 },
  { name: 'STRATEGY_APP_CLIPBOARD_CONTROL', code: 2 },
  { name: 'STRATEGY_APP_DATA_DESENSITIZATION', code: 3 },
  { name: 'STRATEGY_APP_WATERMARK', code: 4 },
  { name: 'STRATEGY_REMOTE_APP_CLIPBOARD_CONTROL', code: 5 },
  { name: 'STRATEGY_REMOTE_APP_ACL', code: 6 },
  { name: 'STRATEGY_APP_UPLOAD_CONTROL', code: 7 },
  { name: 'STRATEGY_APP_AUDIT', code: 8 },
  { name: 'STRATEGY_APP_SECURITY_GATEWAY', code: 9 },
  { name: 'STRATEGY_BROWSER_PAGE_PRINT_CONTROL', code: 10 },
  { name: 'STRATEGY_BROWSER_PAGE_SAVE_CONTROL', code: 11 },
  { name: 'STRATEGY_BROWSER_TRACELESS_MODE_CONTROL', code: 12 },
  { name: 'STRATEGY_BROWSER_DEBUG_CONTROL', code: 13 },
  { name: 'STRATEGY_BROWSER_EXTENSION_DEBUG_CONTROL', code: 14 },
  { name: 'STRATEGY_DOCUMENT_CLIPBOARD_CONTROL', code: 15 },
  { name: 'STRATEGY_DOCUMENT_WATERMARK', code: 16 },
  { name: 'STRATEGY_DOCUMENT_SECURITY_ENV_DETECT', code: 17 },
  { name: 'STRATEGY_APP_DATA_LEAK_PREVENTION', code: 18 },
  { name: 'STRATEGY_MULTIPLE_SESSION_MANAGER', code: 19 },
  { name: 'STRATEGY_SANDBOX_DOCUMENT_WATERMARK', code: 20 },
  { name: 'STRATEGY_CHROME_URLS_CONTROL', code: 21 },
  { name: 'STRATEGY_SSL_PINNING_CONTROL', code: 22 },
  { name: 'STRATEGY_DOCUMENT_DESTRUCTION_CONTROL', code: 23 },
  { name: 'STRATEGY_OUTBOUND_LINK_CONTROL', code: 24 },
  { name: 'STRATEGY_SYSTEM_CLIPBOARD_CONTROL', code: 25 },
];

export const decodeStrategyCodesHexToNames = (encoded: string | undefined | null): string[] => {
  if (!encoded || typeof encoded !== 'string') return [];
  const cleaned = encoded.trim().toLowerCase();
  if (!cleaned) return [];
  const result: string[] = [];
  for (let i = 0; i + 1 < cleaned.length; i += 2) {
    const segment = cleaned.slice(i, i + 2);
    const code = parseInt(segment, 16);
    if (Number.isNaN(code)) continue;
    const found = STRATEGY_ENUM_ORDER.find((s) => s.code === code);
    if (found && !result.includes(found.name)) {
      result.push(found.name);
    }
  }
  return result;
};

export const encodeStrategyNamesToHex = (names: string[]): string => {
  if (!names || names.length === 0) return '';
  const set = new Set(names);
  const ordered = STRATEGY_ENUM_ORDER.filter((s) => set.has(s.name));
  let result = '';
  for (const s of ordered) {
    const code = s.code;
    if (Number.isNaN(code)) continue;
    const hex = code.toString(16).padStart(2, '0');
    result += hex;
  }
  return result;
};

export const collectDescendants = (item: { uid?: string; children?: any[] }, acc: string[]): void => {
  const uid = item.uid;
  if (uid) acc.push(uid);
  if (Array.isArray(item.children)) item.children.forEach((child: any) => collectDescendants(child, acc));
};

export const collectAncestors = (
  item: { uid?: string; children?: any[] },
  targetUid: string,
  path: string[],
  result: string[]
): void => {
  const currentPath = item.uid ? [...path, item.uid] : path;
  if (item.uid === targetUid) {
    currentPath.forEach((u) => { if (!result.includes(u)) result.push(u); });
  }
  if (Array.isArray(item.children)) {
    item.children.forEach((child: any) => collectAncestors(child, targetUid, currentPath, result));
  }
};
