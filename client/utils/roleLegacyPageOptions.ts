/**
 * Legacy nav / module-as-page keys (aligned with server ROLE_DRAWER_LEGACY_PAGE_KEYS).
 * Used by role editor and role list chips.
 */
export function buildLegacyRolePageOptions(t: (key: string) => string): { id: string; label: string }[] {
  return [
    { id: 'DASHBOARD', label: t('dashboard.title') || t('sidebar.dashboard') },
    { id: 'LIST', label: t('sidebar.customers') },
    { id: 'AGENCY', label: t('sidebar.agency') || 'Agency' },
    { id: 'QUOTES', label: t('sidebar.quotes') },
    { id: 'ORDERS', label: t('sidebar.orders') },
    { id: 'PROJECTS', label: t('sidebar.projects') },
    { id: 'TICKETS', label: t('sidebar.tickets') },
    { id: 'KNOWLEDGE', label: t('sidebar.knowledge') },
    { id: 'ALIYUN_BILLING', label: t('sidebar.aliyunBilling') || 'Aliyun Billing' },
    { id: 'DUN_PAYMENT', label: t('sidebar.dun') },
    { id: 'MEMBERS', label: t('sidebar.team') },
    { id: 'AUDIT', label: t('sidebar.audit') },
    { id: 'SETTINGS', label: t('sidebar.config') },
    { id: 'EXPENSE_CLAIM', label: t('member.page.expenseClaim') },
    { id: 'RD_PROJECTS', label: t('member.page.rdProjects') },
    { id: 'TECHNICAL_CENTER', label: t('sidebar.technicalCenter') || 'Technical Center' },
    { id: 'PRODUCT_ROADMAP', label: t('roadmap.title') },
    { id: 'QA', label: t('sidebar.qa') || 'QA' },
    { id: 'HR', label: t('sidebar.hrManagement') || 'HR Management' },
    { id: 'HR_OKR', label: t('sidebar.okrManagement') || 'OKR Management' },
    { id: 'APPROVAL_CENTER', label: t('approval.page.title') || 'Approval Center' },
    { id: 'RECRUITMENT', label: t('member.page.recruitment') },
    { id: 'AI_CHAT', label: t('member.page.aiChat') },
    { id: 'TASKS', label: t('sidebar.tasks') },
    { id: 'LICENSE', label: t('sidebar.license') },
    { id: 'USAGE', label: t('settings.usage.entry') || 'Usage Statistics' },
    { id: 'DELIVERY_ASSETS', label: t('sidebar.deliveryAssets') },
  ];
}

export function formatRolePermissionChipLabel(
  p: string,
  t: (key: string) => string,
  legacyLabelById: Map<string, string>,
): string {
  const legacy = legacyLabelById.get(p);
  if (legacy) return legacy;
  if (p.startsWith('API_')) {
    const rest = p.slice(4);
    const lastUnderscore = rest.lastIndexOf('_');
    if (lastUnderscore <= 0) return p;
    const verb = rest.slice(lastUnderscore + 1);
    const mod = rest.slice(0, lastUnderscore).replace(/_/g, ' ');
    return `${mod} · ${verb}`;
  }
  if (p.startsWith('UI_')) {
    const k = `role.permission.ui.${p}`;
    const label = t(k);
    if (label !== k) return label;
    return p
      .replace(/^UI_/, '')
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return p;
}
