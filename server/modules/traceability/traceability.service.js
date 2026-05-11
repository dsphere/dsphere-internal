import prisma from '../../utils/prisma.js';

const MAX_NODES = 50;
const MAX_DEPTH = 3;

const nodeKey = (type, id) => `${type}:${id}`;

export const getTraceGraph = async (entityType, entityId, tenantId = null) => {
  const nodes = new Map();
  const edges = [];
  const visited = new Set();

  const addNode = (type, id, title, status, url) => {
    const key = nodeKey(type, id);
    if (!nodes.has(key)) {
      nodes.set(key, { type, id: String(id), title: title || '', status: status || '', url: url || '' });
    }
  };

  const addEdge = (fromType, fromId, toType, toId, label) => {
    edges.push({ from: nodeKey(fromType, fromId), to: nodeKey(toType, toId), label: label || '' });
  };

  const parseJsonIds = (val) => {
    if (!val) return [];
    if (Array.isArray(val)) return val.map(String).filter(Boolean);
    if (typeof val === 'string') {
      try { return JSON.parse(val).map(String).filter(Boolean); } catch { return []; }
    }
    return [];
  };

  const walk = async (type, id, depth) => {
    const key = nodeKey(type, id);
    if (visited.has(key) || nodes.size >= MAX_NODES || depth > MAX_DEPTH) return;
    visited.add(key);

    if (type === 'ticket') {
      const ticket = await prisma.tickets.findFirst({
        where: {
          id: parseInt(id, 10),
          ...(tenantId ? { tenant_id: tenantId } : {}),
        },
        select: { id: true, title: true, status: true, customer_id: true, linked_task_ids: true },
      }).catch(() => null);
      if (!ticket) return;
      addNode('ticket', ticket.id, ticket.title, ticket.status, `/tickets/${ticket.id}`);

      if (ticket.customer_id) {
        const cust = await prisma.customers.findFirst({
          where: {
            id: ticket.customer_id,
            ...(tenantId ? { tenant_id: tenantId } : {}),
          },
          select: { id: true, company_name: true, status: true },
        }).catch(() => null);
        if (cust) {
          addNode('customer', cust.id, cust.company_name, cust.status, `/customers/${cust.id}`);
          addEdge('customer', cust.id, 'ticket', ticket.id, 'raised');
        }
      }

      const taskIds = parseJsonIds(ticket.linked_task_ids);
      for (const tid of taskIds.slice(0, 10)) {
        await walk('rdtask', tid, depth + 1);
        addEdge('ticket', ticket.id, 'rdtask', tid, 'linked');
      }
    }

    if (type === 'rdtask') {
      const task = await prisma.rd_tasks.findUnique({ where: { id: String(id) }, select: { id: true, title: true, status: true, project_id: true, product_requirement_id: true, ticket_ids: true } }).catch(() => null);
      if (!task) return;
      if (tenantId) {
        const tenantTicketIds = parseJsonIds(task.ticket_ids).slice(0, 30).map((tid) => Number(tid)).filter((tid) => Number.isFinite(tid));
        if (!tenantTicketIds.length) return;
        const tenantLinkCount = await prisma.tickets.count({
          where: {
            id: { in: tenantTicketIds },
            tenant_id: tenantId,
          },
        }).catch(() => 0);
        if (!tenantLinkCount) return;
      }
      const url = task.project_id ? `/rdprojects/${task.project_id}/tasks/${task.id}` : `/rdprojects`;
      addNode('rdtask', task.id, task.title, task.status, url);

      if (task.product_requirement_id) {
        await walk('requirement', task.product_requirement_id, depth + 1);
        addEdge('requirement', task.product_requirement_id, 'rdtask', task.id, 'implements');
      }

      const ticketIds = parseJsonIds(task.ticket_ids);
      for (const tid of ticketIds.slice(0, 10)) {
        await walk('ticket', tid, depth + 1);
        addEdge('ticket', tid, 'rdtask', task.id, 'linked');
      }

      const qaCases = await prisma.qa_test_cases.findMany({
        where: { linked_rd_task_ids: { not: null } },
        select: { id: true, title: true, case_status: true, linked_rd_task_ids: true },
        take: 20,
      }).catch(() => []);
      for (const tc of qaCases) {
        const linkedTaskIds = parseJsonIds(tc.linked_rd_task_ids);
        if (linkedTaskIds.includes(String(id))) {
          addNode('qa', tc.id, tc.title, tc.case_status, `/qa/${tc.id}`);
          addEdge('rdtask', task.id, 'qa', tc.id, 'tested by');
        }
      }
    }

    if (type === 'requirement') {
      const rows = await prisma.$queryRawUnsafe(
        'SELECT id, title, status, ticket_ids FROM product_requirements WHERE id = ? LIMIT 1',
        String(id),
      ).catch(() => []);
      const req = rows[0];
      if (!req) return;
      if (tenantId) {
        const reqTicketIds = parseJsonIds(req.ticket_ids).slice(0, 30).map((tid) => Number(tid)).filter((tid) => Number.isFinite(tid));
        if (!reqTicketIds.length) return;
        const reqTenantLinkCount = await prisma.tickets.count({
          where: {
            id: { in: reqTicketIds },
            tenant_id: tenantId,
          },
        }).catch(() => 0);
        if (!reqTenantLinkCount) return;
      }
      addNode('requirement', req.id, req.title, req.status, `/product/requirements/${req.id}?tab=PRODUCT_REQUIREMENTS&reqTab=REQUIREMENTS`);

      const ticketIds = parseJsonIds(req.ticket_ids);
      for (const tid of ticketIds.slice(0, 10)) {
        await walk('ticket', tid, depth + 1);
        addEdge('ticket', tid, 'requirement', req.id, 'drives');
      }
    }

    if (type === 'qa') {
      const tc = await prisma.qa_test_cases.findUnique({ where: { id: String(id) }, select: { id: true, title: true, case_status: true, linked_rd_task_ids: true, linked_ticket_ids: true, linked_product_requirement_ids: true } }).catch(() => null);
      if (!tc) return;
      if (tenantId) {
        const qaTicketIds = parseJsonIds(tc.linked_ticket_ids).slice(0, 30).map((tid) => Number(tid)).filter((tid) => Number.isFinite(tid));
        if (!qaTicketIds.length) return;
        const qaTenantLinkCount = await prisma.tickets.count({
          where: {
            id: { in: qaTicketIds },
            tenant_id: tenantId,
          },
        }).catch(() => 0);
        if (!qaTenantLinkCount) return;
      }
      addNode('qa', tc.id, tc.title, tc.case_status, `/qa/${tc.id}`);

      for (const tid of parseJsonIds(tc.linked_rd_task_ids).slice(0, 10)) {
        await walk('rdtask', tid, depth + 1);
        addEdge('rdtask', tid, 'qa', tc.id, 'tested by');
      }
      for (const tid of parseJsonIds(tc.linked_ticket_ids).slice(0, 10)) {
        await walk('ticket', tid, depth + 1);
        addEdge('ticket', tid, 'qa', tc.id, 'validates');
      }
      for (const rid of parseJsonIds(tc.linked_product_requirement_ids).slice(0, 10)) {
        await walk('requirement', rid, depth + 1);
        addEdge('requirement', rid, 'qa', tc.id, 'validates');
      }
    }

    if (type === 'customer') {
      const cust = await prisma.customers.findFirst({
        where: {
          id: parseInt(id, 10),
          ...(tenantId ? { tenant_id: tenantId } : {}),
        },
        select: { id: true, company_name: true, status: true },
      }).catch(() => null);
      if (!cust) return;
      addNode('customer', cust.id, cust.company_name, cust.status, `/customers/${cust.id}`);

      const tickets = await prisma.tickets.findMany({
        where: {
          customer_id: cust.id,
          ...(tenantId ? { tenant_id: tenantId } : {}),
        },
        select: { id: true, title: true, status: true },
        take: 10,
      }).catch(() => []);
      for (const t of tickets) {
        addNode('ticket', t.id, t.title, t.status, `/tickets/${t.id}`);
        addEdge('customer', cust.id, 'ticket', t.id, 'raised');
        await walk('ticket', t.id, depth + 1);
      }
    }
  };

  await walk(entityType, entityId, 0);

  return { nodes: Array.from(nodes.values()), edges };
};
