/**
 * Contact PII masking aligned with `server/modules/customers/customer.controller.js`
 * (`maskPersonName`, `maskEmail`, `maskPhone` on contacts). Keeps UI consistent with API rules.
 */

export const maskPersonName = (name = ''): string => {
  const s = String(name).trim();
  if (!s) return s;
  return s
    .split(/\s+/)
    .map((part) => {
      const p = part.trim();
      if (!p) return '';
      if (p.length <= 1) return '*';
      return `${p[0]}${'*'.repeat(p.length - 1)}`;
    })
    .filter(Boolean)
    .join(' ');
};

export const maskContactEmail = (email = ''): string => {
  if (!email || !email.includes('@')) return email;
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  const maskedLocal =
    local.length <= 1 ? '*' : `${local[0]}${'*'.repeat(Math.max(local.length - 1, 1))}`;
  const [host, ...rest] = domain.split('.');
  const tld = rest.length ? `.${rest.join('.')}` : '';
  const maskedHost = host ? `${host[0]}${'*'.repeat(Math.max(host.length - 1, 1))}` : '*';
  return `${maskedLocal}@${maskedHost}${tld}`;
};

export const maskContactPhone = (phone = ''): string => {
  if (!phone) return phone;
  const chars = String(phone);
  if (chars.length <= 4) return '*'.repeat(chars.length);
  return `${chars.slice(0, 3)}${'*'.repeat(Math.max(chars.length - 5, 1))}${chars.slice(-2)}`;
};
