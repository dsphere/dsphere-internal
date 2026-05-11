export function entityTypeLabel(t: (key: string) => string, code: string): string {
    const k = `counterparty.entityType.${code}`;
    const v = t(k);
    return v === k ? code : v;
}
