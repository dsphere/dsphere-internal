import prisma from '../../utils/prisma.js';
import { sendEmail } from '../../emailService.js';
import { getOrderChangeTemplate, getExpirationTemplate } from '../../templates/email.js';

const getRecipientsForOrder = async (accountManagerName) => {
  try {
    // 1. Get Admins and Accountants using role_ids JSON column
    // Prisma's array_contains works for JSON arrays in MySQL
    const systemUsers = await prisma.users.findMany({
      where: {
        OR: [
          { role_ids: { array_contains: "Admin" } },
          { role_ids: { array_contains: "Accountant" } }
        ]
      },
      select: { email: true }
    });

    // 2. Get the linked Sales person (Account Manager)
    let salesEmail = null;
    if (accountManagerName) {
      const salesUser = await prisma.users.findFirst({
        where: { name: accountManagerName },
        select: { email: true }
      });
      if (salesUser) {
        salesEmail = salesUser.email;
      }
    }

    // 3. Merge and deduplicate
    const emails = new Set(systemUsers.map(u => u.email));
    if (salesEmail) emails.add(salesEmail);

    return Array.from(emails);
  } catch (error) {
    console.error('Error fetching recipients:', error);
    return [];
  }
};

export const notifyOrderChange = async (type, order, changes = null) => {
  // We need to fetch the customer name and account manager if not fully populated in the order object
  let fullOrder = { ...order };

  if (!fullOrder.companyName || !fullOrder.accountManager) {
    try {
      const customer = await prisma.customers.findUnique({
        where: { id: parseInt(order.customerId) },
        select: { company_name: true, following_sales_member: true }
      });
      
      if (customer) {
        fullOrder.companyName = customer.company_name;
        fullOrder.accountManager = customer.following_sales_member;
      }
    } catch (e) {
      console.error("Error fetching customer details for notification", e);
    }
  }

  const recipients = await getRecipientsForOrder(fullOrder.accountManager);
  if (recipients.length === 0) return;

  const html = getOrderChangeTemplate(type, fullOrder, changes);
  const typeMap = {
    'NEW': '新订单',
    'RENEW': '续签',
    'UPGRADE': '升级',
    'PAYMENT': '收款',
    'INVOICE': '发票'
  };
  const subject = `[DSphere] ${typeMap[type] || type} - ${fullOrder.companyName}`;

  console.log(`Sending ${type} notification to: ${recipients.join(', ')}`);

  // Send individually or as BCC
  for (const email of recipients) {
    await sendEmail(email, subject, html);
  }
};

export const notifyExpiration = async (order, daysRemaining) => {
  const recipients = await getRecipientsForOrder(order.accountManager);
  if (recipients.length === 0) return;

  const html = getExpirationTemplate(order, daysRemaining);
  const subject = `[紧急] 续签提醒：${order.companyName} (剩余 ${daysRemaining} 天)`;

  console.log(`Sending Expiration (${daysRemaining}d) notification to: ${recipients.join(', ')}`);

  for (const email of recipients) {
    await sendEmail(email, subject, html);
  }
};
