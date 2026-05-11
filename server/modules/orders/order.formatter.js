export const formatOrder = (o) => {
  return {
    id: o.id.toString(),
    customerId: o.customer_id.toString(),
    companyName: (o.customers ? o.customers.company_name : o.company_name) || 'Unknown',
    accountManager: (o.customers ? o.customers.following_sales_member : o.account_manager) || 'Unknown',
    projectName: o.project_name,
    startDate: o.start_date ? new Date(o.start_date).toISOString().split('T')[0] : null,
    endDate: o.end_date ? new Date(o.end_date).toISOString().split('T')[0] : null,
    requirement: o.requirement,
    deploymentType: o.deployment_type,
    payMode: o.pay_mode,
    orderType: o.order_type,
    productFeatures: (typeof o.product_features === 'string' ? JSON.parse(o.product_features) : o.product_features) || [],
    contractUrl: o.contract_url,
    licenseUrl: o.license_url,
    userCount: o.user_count,
    totalPrice: Number(o.total_price),
    agreedUnitPrice: Number(o.agreed_unit_price),
    receivedPayment: Number(o.received_payment),
    invoiceUrl: o.invoice_url,
    paymentSchedule: (typeof o.payment_schedule === 'string' ? JSON.parse(o.payment_schedule) : o.payment_schedule) || [],
    quoteId: o.quote_id,
    createdBy: o.created_by || null,
    createdAt: o.created_at
  };
};
