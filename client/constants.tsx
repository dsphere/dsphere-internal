
import { Customer, CustomerStatus, InteractionType, SalesMember } from './types';

export const MOCK_MEMBERS: SalesMember[] = [
  {
    id: 'm1',
    name: 'Sarah Jenkins',
    role: 'Senior Account Executive',
    email: 'sarah.j@example.com',
    phone: '+1 (555) 123-4567',
    location: 'San Francisco, CA',
    activeClients: 12,
    totalRevenue: 2400000,
    avatarUrl: 'SJ'
  },
  {
    id: 'm2',
    name: 'Mike Ross',
    role: 'Business Development Manager',
    email: 'mike.r@example.com',
    phone: '+1 (555) 987-6543',
    location: 'Chicago, IL',
    activeClients: 8,
    totalRevenue: 1500000,
    avatarUrl: 'MR'
  },
  {
    id: 'm3',
    name: 'Jessica Pearson',
    role: 'VP of Sales',
    email: 'jessica.p@example.com',
    phone: '+1 (555) 555-0199',
    location: 'New York, NY',
    activeClients: 5,
    totalRevenue: 8500000,
    avatarUrl: 'JP'
  },
  {
    id: 'm4',
    name: 'Harvey Specter',
    role: 'Closer',
    email: 'harvey.s@example.com',
    phone: '+1 (555) 777-8888',
    location: 'New York, NY',
    activeClients: 3,
    totalRevenue: 12000000,
    avatarUrl: 'HS'
  }
];

export const MOCK_CUSTOMERS: Customer[] = [
  {
    id: '1',
    companyName: 'TechNova Solutions',
    shortName: 'TechNova',
    industry: 'Software',
    status: CustomerStatus.Active,
    annualRevenue: 1200000,
    employeeCount: 150,
    phoneNumber: '+1-555-0100',
    taxId: 'US-99887766',
    location: 'San Francisco, CA',
    addresses: [{ id: 'a1', type: 'HQ', address: 'San Francisco, CA' }],
    website: 'www.technova.com',
    followingSalesMember: 'Sarah Jenkins',
    tags: ['High Value', 'SaaS', 'Renewal Soon'],
    lastInteractionDate: '2023-10-20',
    lastInteractionSummary: 'Sent pricing for AI module',
    contacts: [
      { id: 'c1', name: 'Alice Chen', role: 'CTO', email: 'alice@technova.com', phone: '+1-555-0101' },
      { id: 'c2', name: 'Bob Smith', role: 'Procurement Manager', email: 'bob@technova.com', phone: '+1-555-0102' },
    ],
    bankAccounts: [
      { id: 'b1', bankName: 'Silicon Valley Bank', accountName: 'TechNova Operating', accountNumber: '****5678', currency: 'USD', routingNumber: '121000358' }
    ],
    interactions: [
      {
        id: 'i1',
        type: InteractionType.Meeting,
        date: '2023-10-15',
        summary: 'Q3 Business Review',
        details: 'discussed Q3 performance, up 15% YoY. Client requested info on the new AI module.',
        sentiment: 'Positive',
        createdBy: 'Sarah Jenkins'
      },
      {
        id: 'i2',
        type: InteractionType.Email,
        date: '2023-10-20',
        summary: 'Sent pricing for AI module',
        details: 'Sent standard enterprise pricing tier. Awaiting feedback.',
        sentiment: 'Neutral',
        createdBy: 'Sarah Jenkins'
      }
    ]
  },
  {
    id: '2',
    companyName: 'Logistics Pro',
    shortName: 'LogiPro',
    industry: 'Transportation',
    status: CustomerStatus.Prospect,
    annualRevenue: 5000000,
    employeeCount: 500,
    phoneNumber: '+1-555-0200',
    taxId: 'US-11223344',
    location: 'Chicago, IL',
    addresses: [{ id: 'a2', type: 'HQ', address: 'Chicago, IL' }],
    website: 'www.logisticspro.com',
    followingSalesMember: 'Mike Ross',
    tags: ['Enterprise', 'Cold Lead'],
    lastInteractionDate: '2023-09-10',
    lastInteractionSummary: 'Introductory Call',
    contacts: [
      { id: 'c3', name: 'David Miller', role: 'VP Operations', email: 'david@logisticspro.com', phone: '+1-555-0201' },
    ],
    bankAccounts: [],
    interactions: [
      {
        id: 'i3',
        type: InteractionType.Call,
        date: '2023-09-10',
        summary: 'Introductory Call',
        details: 'Client expressed interest but budget cycle is closed until Jan 2024.',
        sentiment: 'Neutral',
        createdBy: 'Mike Ross'
      }
    ]
  },
  {
    id: '3',
    companyName: 'GreenLeaf Organics',
    industry: 'Retail',
    status: CustomerStatus.Churned,
    annualRevenue: 750000,
    employeeCount: 45,
    phoneNumber: '+1-555-0300',
    taxId: 'US-55443322',
    location: 'Portland, OR',
    addresses: [{ id: 'a3', type: 'HQ', address: 'Portland, OR' }],
    website: 'www.greenleaf.com',
    followingSalesMember: 'Sarah Jenkins',
    tags: ['Small Biz', 'Win-back'],
    lastInteractionDate: '2023-08-01',
    lastInteractionSummary: 'Cancellation Notice',
    contacts: [
      { id: 'c4', name: 'Eva Green', role: 'Founder', email: 'eva@greenleaf.com', phone: '+1-555-0301' },
    ],
    bankAccounts: [],
    interactions: [
      {
        id: 'i4',
        type: InteractionType.Email,
        date: '2023-08-01',
        summary: 'Cancellation Notice',
        details: 'Client decided to switch to a cheaper competitor due to budget cuts.',
        sentiment: 'Negative',
        createdBy: 'Sarah Jenkins'
      }
    ]
  },
   {
    id: '4',
    companyName: 'Quantum Finance',
    industry: 'Finance',
    status: CustomerStatus.Active,
    annualRevenue: 8500000,
    employeeCount: 1200,
    phoneNumber: '+1-555-0400',
    taxId: 'US-99001122',
    location: 'New York, NY',
    addresses: [{ id: 'a4', type: 'HQ', address: 'New York, NY' }],
    website: 'www.quantumfi.com',
    followingSalesMember: 'Jessica Pearson',
    tags: ['VIP', 'Finance', 'Early Adopter'],
    lastInteractionDate: '2023-11-01',
    lastInteractionSummary: 'Security Audit Review',
    contacts: [
       { id: 'c5', name: 'Louis Litt', role: 'Senior Partner', email: 'louis@quantumfi.com', phone: '+1-555-0401' },
    ],
    bankAccounts: [],
    interactions: [
      {
        id: 'i5',
        type: InteractionType.Meeting,
        date: '2023-11-01',
        summary: 'Security Audit Review',
        details: 'Client is happy with the new security patch. Wants to expand licenses by 20%.',
        sentiment: 'Positive',
        createdBy: 'Jessica Pearson'
      }
    ]
  }
];
