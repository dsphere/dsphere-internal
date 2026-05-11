import { getTicketsV2 } from '../tickets/ticket.service.js';
import { getCustomerList } from '../customers/customer.service.js';
import { getTasks } from '../rd_projects/rdProject.service.js';
import { getTestCases } from '../qa/qa.service.js';
import { searchEntries as searchKnowledge } from '../knowledge/customerqa.service.js';
import requirementService from '../requirements/requirement.service.js';

const SEARCH_LIMIT = 5;

const safeCall = (label, fn) =>
  fn().then(
    (r) => ({ label, ok: true, data: r }),
    (err) => ({ label, ok: false, error: err?.message || String(err) }),
  );

const normalise = (type, items) =>
  items.map((i) => ({ type, id: String(i.id), title: i.title, subtitle: i.subtitle || '', url: i.url || '', updatedAt: i.updatedAt || null }));

export const globalSearch = async (q, types, userId, auth) => {
  if (!q || !q.trim()) return [];
  const term = q.trim();
  const tenantId = auth?.tenantId || null;
  if (!tenantId) return [];
  const wantAll = !types || types.length === 0;
  const want = (t) => wantAll || types.includes(t);

  const jobs = [];

  if (want('ticket')) {
    jobs.push(
      safeCall('ticket', async () => {
        const res = await getTicketsV2({ q: term, page: 1, pageSize: SEARCH_LIMIT }, tenantId);
        return (res?.data || []).map((t) => ({
          id: t.id,
          title: t.title,
          subtitle: t.customerName || t.status || '',
          url: `/tickets/${t.id}`,
          updatedAt: t.updatedAt,
        }));
      }),
    );
  }

  if (want('customer')) {
    jobs.push(
      safeCall('customer', async () => {
        const res = await getCustomerList({ search: term, page: 1, limit: SEARCH_LIMIT, tenantId });
        return (res?.data || []).map((c) => ({
          id: c.id,
          title: c.company_name || c.companyName || '',
          subtitle: c.short_name || c.shortName || '',
          url: `/customers/${c.id}`,
          updatedAt: c.updated_at || null,
        }));
      }),
    );
  }

  if (want('rdtask')) {
    jobs.push(
      safeCall('rdtask', async () => {
        const isFullAccess = auth?.pageAccess?.includes('RD_PROJECTS_READ') || auth?.pageAccess?.includes('RD_PROJECTS_EDIT') || false;
        const res = await getTasks(userId, isFullAccess, null, term, 1, SEARCH_LIMIT, {}, { compactList: true }, tenantId);
        return (res?.data || []).map((t) => ({
          id: t.id,
          title: t.title,
          subtitle: t.projectName || t.status || '',
          url: t.projectId ? `/rdprojects/${t.projectId}/tasks/${t.id}` : `/rdprojects`,
          updatedAt: t.updatedAt || t.updated_at || null,
        }));
      }),
    );
  }

  if (want('qa')) {
    jobs.push(
      safeCall('qa', async () => {
        const res = await getTestCases(
            { search: term, page: 1, limit: SEARCH_LIMIT },
            tenantId
        );
        const list = Array.isArray(res) ? res : res?.data || [];
        return list.map((tc) => ({
          id: tc.id,
          title: tc.title,
          subtitle: `CASE-${tc.caseNo || ''}`,
          url: `/qa/${tc.id}`,
          updatedAt: tc.updatedAt || tc.updated_at || null,
        }));
      }),
    );
  }

  if (want('knowledge')) {
    jobs.push(
      safeCall('knowledge', async () => {
        const res = await searchKnowledge(term, { page: 1, limit: SEARCH_LIMIT }, tenantId);
        return (res?.data || []).map((k) => ({
          id: k.id,
          title: k.title,
          subtitle: k.categoryName || k.productModule || '',
          url: `/knowledge/${k.id}`,
          updatedAt: k.createdAt || null,
        }));
      }),
    );
  }

  if (want('requirement')) {
    jobs.push(
      safeCall('requirement', async () => {
        const res = await requirementService.getRequirements({ search: term, page: 1, limit: SEARCH_LIMIT });
        const list = Array.isArray(res) ? res : res?.data || [];
        return list.map((r) => ({
          id: r.id,
          title: r.title,
          subtitle: r.status || '',
          url: `/product/requirements/${r.id}?tab=PRODUCT_REQUIREMENTS&reqTab=REQUIREMENTS`,
          updatedAt: r.updated_at || null,
        }));
      }),
    );
  }

  const results = await Promise.allSettled(jobs);
  const output = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value.ok) {
      output.push(...normalise(r.value.label, r.value.data));
    }
  }
  return output;
};
