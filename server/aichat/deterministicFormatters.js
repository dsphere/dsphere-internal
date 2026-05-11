/**
 * Deterministic formatters for tool results.
 * Bypasses LLM response and shows actual data from tools.
 */

import { createAiLogger } from './logger.js';

const logger = createAiLogger('deterministic-formatters');

export function isMembersListIntent(userText) {
  const text = String(userText || '').trim();
  if (!text) return false;
  return /查看成员|成员列表|列出成员|团队成员|员工列表|查看团队成员|team members?|view members?|list members?|show members?/i.test(text);
}

export function formatMembersListFromToolData(userText, toolEnvelopes, lang = 'zh') {
  if (!isMembersListIntent(userText)) return null;
  
  const lastMembersTool = [...(toolEnvelopes || [])]
    .reverse()
    .find((item) => item?.toolName === 'members.list_members');
  
  if (!lastMembersTool) return null;
  
  if (lastMembersTool?.envelope?.error) {
    logger.warn('[formatMembersListFromToolData] Tool returned error', {
      error: lastMembersTool.envelope.error,
    });
    return lang === 'en'
      ? 'Sorry, failed to retrieve team member data. Please try again or contact administrator.'
      : '抱歉，获取团队成员数据失败。请重试或联系管理员。';
  }
  
  const members = lastMembersTool?.envelope?.data?.members;
  
  if (!Array.isArray(members)) {
    logger.warn('[formatMembersListFromToolData] Tool called but no members array found', {
      hasEnvelope: !!lastMembersTool?.envelope,
      envelopeKeys: Object.keys(lastMembersTool?.envelope || {}),
      dataKeys: Object.keys(lastMembersTool?.envelope?.data || {}),
    });
    return lang === 'en'
      ? 'No team members were found or data could not be retrieved.'
      : '未找到团队成员数据或无法获取数据。';
  }

  if (members.length === 0) {
    return lang === 'en'
      ? 'No team members were found in the current tenant.'
      : '当前租户下未找到团队成员。';
  }

  const rows = members.slice(0, 100).map((member) => {
    const name = String(member?.name || '').trim() || (lang === 'en' ? 'Unnamed member' : '未命名成员');
    const email = String(member?.email || '').trim();
    const roleTitle = String(member?.roleTitle || '').trim();
    if (email && roleTitle) return `- ${name} (${email}) - ${roleTitle}`;
    if (email) return `- ${name} (${email})`;
    if (roleTitle) return `- ${name} - ${roleTitle}`;
    return `- ${name}`;
  });

  const header = lang === 'en'
    ? 'Here are the team members from the internal system:'
    : '以下是内部系统中的团队成员：';
  return [header, ...rows].join('\n');
}

export function isCustomersListIntent(userText) {
  const text = String(userText || '').trim();
  if (!text) return false;
  return /查看客户|客户列表|列出客户|所有客户|显示客户|有哪些客户|最近客户|list customers?|view customers?|show customers?|recent customers?|all customers?|my customers?|get customers?/i.test(text);
}

export function formatCustomersListFromToolData(userText, toolEnvelopes, lang = 'zh') {
  if (!isCustomersListIntent(userText)) return null;
  
  const lastCustomersTool = [...(toolEnvelopes || [])]
    .reverse()
    .find((item) => item?.toolName === 'customers.list_customers');
  
  if (!lastCustomersTool) return null;
  
  if (lastCustomersTool?.envelope?.error) {
    logger.warn('[formatCustomersListFromToolData] Tool returned error', {
      error: lastCustomersTool.envelope.error,
    });
    return lang === 'en'
      ? 'Sorry, failed to retrieve customer data. Please try again or contact administrator.'
      : '抱歉，获取客户数据失败。请重试或联系管理员。';
  }
  
  const customers = lastCustomersTool?.envelope?.data?.data;
  
  if (!Array.isArray(customers)) {
    logger.warn('[formatCustomersListFromToolData] Tool called but no customers array found', {
      hasEnvelope: !!lastCustomersTool?.envelope,
      envelopeKeys: Object.keys(lastCustomersTool?.envelope || {}),
      dataKeys: Object.keys(lastCustomersTool?.envelope?.data || {}),
    });
    return lang === 'en'
      ? 'No customers were found or data could not be retrieved.'
      : '未找到客户数据或无法获取数据。';
  }

  if (customers.length === 0) {
    return lang === 'en'
      ? 'No customers were found in the current tenant.'
      : '当前租户下未找到客户。';
  }

  const rows = customers.slice(0, 100).map((customer) => {
    const name = String(customer?.company_name || customer?.companyName || customer?.name || '').trim() 
      || (lang === 'en' ? 'Unnamed customer' : '未命名客户');
    const shortName = String(customer?.short_name || customer?.shortName || '').trim();
    const industry = String(customer?.industry || '').trim();
    const status = String(customer?.status || '').trim();
    const salesMember = String(customer?.following_sales_member || customer?.followingSalesMember || '').trim();
    
    const parts = [name];
    if (shortName) parts.push(`(${shortName})`);
    if (industry) parts.push(industry);
    if (status) parts.push(status);
    if (salesMember) parts.push(lang === 'en' ? `Sales: ${salesMember}` : `跟进人: ${salesMember}`);
    return `- ${parts.join(' | ')}`;
  });

  const header = lang === 'en'
    ? 'Here are the customers from the internal system:'
    : '以下是内部系统中的客户：';
  return [header, ...rows].join('\n');
}
