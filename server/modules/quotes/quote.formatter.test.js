
import { formatQuote } from './quote.formatter.js';

describe('Quote Formatter', () => {
  it('should format quote with all fields present', () => {
    const row = {
      id: 1,
      customer_id: 100,
      customers: {
        company_name: 'Tech Corp',
        short_name: 'TC'
      },
      project_id: 200,
      projects: {
        name: 'Project X'
      },
      quote_number: 'Q-001',
      title: 'Quote 1',
      status: 'Draft',
      recipient: 'John Doe',
      agency_id: 5,
      agent_level: 'Gold',
      issue_date: '2023-01-01',
      valid_until: '2023-02-01',
      total_amount: '1000.50',
      notes: 'Some notes',
      description: 'Desc',
      created_by: 1,
      deployment_type: 'On-Premise',
      quote_type: 'Renewal',
      pay_mode: 'Monthly',
      unit_category: 'License',
      user_count: '10',
      upgrade_unit_price: '50.00',
      customerAddress: '123 St',
      customerContact: 'John',
      customerEmail: 'john@example.com'
    };

    const items = [
      {
        id: 10,
        description: 'Item 1',
        quantity: 2,
        unit_price: '100.00',
        amount: '200.00'
      }
    ];

    const result = formatQuote(row, items);

    expect(result).toEqual({
      id: '1',
      customerId: '100',
      customerName: 'Tech Corp',
      customerShortName: 'TC',
      projectId: '200',
      projectName: 'Project X',
      quoteNumber: 'Q-001',
      title: 'Quote 1',
      status: 'Draft',
      recipient: 'John Doe',
      agencyId: '5',
      agentLevel: 'Gold',
      issueDate: '2023-01-01',
      validUntil: '2023-02-01',
      totalAmount: 1000.5,
      notes: 'Some notes',
      description: 'Desc',
      createdBy: 1,
      deploymentType: 'On-Premise',
      quoteType: 'Renewal',
      payMode: 'Monthly',
      unitCategory: 'License',
      userCount: 10,
      upgradeUnitPrice: 50,
      items: [
        {
          id: '10',
          description: 'Item 1',
          quantity: 2,
          unitPrice: 100,
          amount: 200
        }
      ],
      productFeatures: ['Item 1'],
      customerAddress: '123 St',
      customerContact: 'John',
      customerEmail: 'john@example.com'
    });
  });

  it('should format quote with minimal fields (defaults)', () => {
    const row = {
      id: 1,
      customer_id: 100,
      // Missing customers object, using flat fields
      company_name: 'Fallback Corp',
      short_name: 'FC',
      // Missing projects object and project_id
      project_name: 'Fallback Project',
      quote_number: 'Q-002',
      title: 'Quote 2',
      status: 'Sent',
      // Missing optional fields
      created_by: 1
    };

    const result = formatQuote(row);

    expect(result).toEqual({
      id: '1',
      customerId: '100',
      customerName: 'Fallback Corp',
      customerShortName: 'FC',
      projectId: null,
      projectName: 'Fallback Project',
      quoteNumber: 'Q-002',
      title: 'Quote 2',
      status: 'Sent',
      recipient: 'Customer',
      agencyId: null,
      agentLevel: null,
      issueDate: '',
      validUntil: '',
      totalAmount: 0,
      notes: undefined,
      description: '',
      createdBy: 1,
      deploymentType: 'SaaS',
      quoteType: 'Standard',
      payMode: 'Annual',
      unitCategory: '',
      userCount: 0,
      upgradeUnitPrice: 0,
      items: [],
      productFeatures: [],
      customerAddress: null,
      customerContact: null,
      customerEmail: null
    });
  });

  it('should handle null/undefined values correctly', () => {
    const row = {
      id: 1,
      customer_id: 100,
      company_name: 'Corp',
      short_name: 'C',
      project_id: null,
      project_name: null,
      quote_number: 'Q-003',
      title: 'Quote 3',
      status: 'Draft',
      created_by: 1,
      issue_date: null,
      valid_until: null,
      total_amount: null,
      description: null,
      deployment_type: null,
      quote_type: null,
      pay_mode: null,
      unit_category: null,
      user_count: null,
      upgrade_unit_price: null
    };

    const items = [
      {
        id: 11,
        description: 'Item 2',
        quantity: 1,
        unit_price: null,
        amount: null
      }
    ];

    const result = formatQuote(row, items);

    expect(result.projectId).toBeNull();
    expect(result.projectName).toBeNull();
    expect(result.issueDate).toBe('');
    expect(result.validUntil).toBe('');
    expect(result.totalAmount).toBe(0);
    expect(result.description).toBe('');
    expect(result.deploymentType).toBe('SaaS');
    expect(result.quoteType).toBe('Standard');
    expect(result.payMode).toBe('Annual');
    expect(result.unitCategory).toBe('');
    expect(result.userCount).toBe(0);
    expect(result.upgradeUnitPrice).toBe(0);
    expect(result.items[0].unitPrice).toBe(0);
    expect(result.items[0].amount).toBe(0);
  });
});
