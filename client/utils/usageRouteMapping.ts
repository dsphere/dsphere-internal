/**
 * Maps current pathname to (module, function) for usage reporting.
 * Pairs must exist in usageConstants (server + client) — see document-prd/modules/module-function-usage/api.md.
 */

export function getUsageFromPath(pathname: string): { module: string; function: string } | null {
  const path = (pathname || '').replace(/\/$/, '') || '/';

  if (path === '/home') return { module: 'HOME', function: 'view' };
  if (path === '/dashboard') return { module: 'DASHBOARD', function: 'view' };

  if (path === '/customers') return { module: 'LIST', function: 'list_view' };
  if (/^\/customers\/[^/]+$/.test(path)) return { module: 'LIST', function: 'detail_open' };

  // SALES PROJECTS: all paths under /salesprojects (including nested) stay PROJECTS — never match /sales/* below.
  if (path.startsWith('/salesprojects')) {
    if (path === '/salesprojects') return { module: 'PROJECTS', function: 'list_view' };
    return { module: 'PROJECTS', function: 'detail_open' };
  }

  // SALES: detail when viewing a quote/order/dun; else list_view (use /sales and /sales/... only — not prefix /sales)
  if (/^\/sales\/quotes\/[^/]+$/.test(path) || /^\/sales\/orders\/[^/]+$/.test(path) || /^\/sales\/dun\/[^/]+$/.test(path)) {
    return { module: 'SALES', function: 'detail_open' };
  }
  if (path === '/sales' || path.startsWith('/sales/')) return { module: 'SALES', function: 'list_view' };

  // RD_PROJECTS: detail when viewing a specific project (/rdprojects/:id or /rdprojects/:id/...)
  if (/^\/rdprojects\/[^/]+(\/|$)/.test(path) && path !== '/rdprojects') return { module: 'RD_PROJECTS', function: 'detail_open' };
  if (path.startsWith('/rdprojects')) return { module: 'RD_PROJECTS', function: 'list_view' };

  if (path === '/tickets') return { module: 'TICKETS', function: 'list_view' };
  if (path === '/tickets/new') return { module: 'TICKETS', function: 'create' };
  if (/^\/tickets\/[^/]+$/.test(path)) return { module: 'TICKETS', function: 'detail_open' };

  if (path.startsWith('/tasks')) return { module: 'TASKS', function: 'list_view' };

  if (path.startsWith('/product')) return { module: 'PRODUCT_ROADMAP', function: 'list_view' };

  // EXPENSE_CLAIM: detail when viewing a claim or report or purchase-request
  if (
    /^\/expense\/claims\/[^/]+$/.test(path) ||
    /^\/expense\/reports\/[^/]+$/.test(path) ||
    /^\/expense\/employee-loans\/[^/]+$/.test(path) ||
    /^\/expense\/employee-loans\/writeoff\/[^/]+$/.test(path)
  ) {
    return { module: 'EXPENSE_CLAIM', function: 'detail_open' };
  }
  if (path.startsWith('/expense')) return { module: 'EXPENSE_CLAIM', function: 'list_view' };

  // RECRUITMENT: detail when viewing a job or candidate
  if (/^\/recruitment\/jobs\/[^/]+$/.test(path) || /^\/recruitment\/candidates\/[^/]+$/.test(path)) {
    return { module: 'RECRUITMENT', function: 'detail_open' };
  }
  if (path.startsWith('/recruitment')) return { module: 'RECRUITMENT', function: 'list_view' };

  if (path === '/hr') return { module: 'HR', function: 'view' };
  if (path.startsWith('/hr-okr') || path.startsWith('/hr/okr')) return { module: 'HR_OKR', function: 'list_view' };

  if (path === '/members') return { module: 'MEMBERS', function: 'list_view' };
  if (/^\/members\/[^/]+$/.test(path)) return { module: 'MEMBERS', function: 'detail_open' };

  if (path === '/settings') return { module: 'SETTINGS', function: 'view' };
  if (path === '/ai-llm') return { module: 'SETTINGS', function: 'view' };
  if (path === '/settings/usage') return { module: 'SETTINGS', function: 'view' };
  if (path === '/settings/automation') return { module: 'SETTINGS', function: 'view' };

  if (path === '/technical-center' || path.startsWith('/technical-center/')) {
    return { module: 'TECHNICAL_CENTER', function: 'view' };
  }

  if (path === '/skill-marketplace') return { module: 'SKILL_MARKETPLACE', function: 'list_view' };
  if (path === '/approval-center') return { module: 'APPROVAL_CENTER', function: 'view' };

  // QA: create (new), detail_open (test case or inventory detail), list_view
  if (path === '/qa/new') return { module: 'QA', function: 'create' };
  if (/^\/qa\/inventory\/[^/]+$/.test(path) || (path.startsWith('/qa/') && /^\/qa\/[^/]+$/.test(path))) return { module: 'QA', function: 'detail_open' };
  if (path.startsWith('/qa')) return { module: 'QA', function: 'list_view' };

  if (path === '/audit') return { module: 'AUDIT', function: 'view' };
  if (path.startsWith('/license')) return { module: 'LICENSE', function: 'view' };

  if (path === '/knowledge' || path === '/knowledge/search' || path === '/knowledge/settings') return { module: 'KNOWLEDGE', function: 'list_view' };
  if (path === '/knowledge/new') return { module: 'KNOWLEDGE', function: 'create' };
  if (/^\/knowledge\/[^/]+$/.test(path)) return { module: 'KNOWLEDGE', function: 'detail_open' };
  if (/^\/knowledge\/[^/]+\/edit$/.test(path)) return { module: 'KNOWLEDGE', function: 'edit' };

  return null;
}
