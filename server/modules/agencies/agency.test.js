import { jest } from '@jest/globals';

// Mock dependencies
const mockEncrypt = jest.fn((val) => val ? `encrypted_${val}` : null);
const mockDecrypt = jest.fn((val) => val ? `decrypted_${val}` : null);
const mockLogAction = jest.fn();

jest.unstable_mockModule('../../encryption.js', () => ({
  encrypt: mockEncrypt,
  decrypt: mockDecrypt
}));

jest.unstable_mockModule('../../auditService.js', () => ({
  logAction: mockLogAction
}));

const mockFindMany = jest.fn();
const mockFindUnique = jest.fn();
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
const mockUpsert = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    agencies: {
      findMany: mockFindMany,
      findUnique: mockFindUnique,
      create: mockCreate,
      update: mockUpdate,
      delete: mockDelete
    },
    agency_contacts: {
      create: mockCreate,
      update: mockUpdate,
      delete: mockDelete,
      findUnique: mockFindUnique
    },
    communication_channels: {
      upsert: mockUpsert
    }
  }
}));

// Dynamic imports
const { 
  getAllAgencies, 
  getAgencyById, 
  createAgency, 
  updateAgency, 
  deleteAgency, 
  createAgencyContact, 
  updateAgencyContact, 
  deleteAgencyContact 
} = await import('./agency.service.js');
const { formatAgency } = await import('./agency.formatter.js');

describe('Agency Module', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('formatter', () => {
    test('should format agency correctly', () => {
      const input = {
        id: 1,
        agency_name: 'Test Agency',
        short_name: 'TA',
        created_at: new Date('2023-01-01'),
        agency_contacts: [{
          id: 10,
          name: 'Contact1',
          email: 'enc_email',
          phone: 'enc_phone'
        }]
      };

      const output = formatAgency(input);
      expect(output.id).toBe('1');
      expect(output.agencyName).toBe('Test Agency');
      expect(output.contacts[0].email).toBe('decrypted_enc_email');
    });

    test('should format agency with missing contacts', () => {
      const input = {
        id: 1,
        agency_name: 'Test Agency',
        agency_contacts: null
      };
      const output = formatAgency(input);
      expect(output.contacts).toEqual([]);
    });
    test('should format agency with complex tags', () => {
        const input = {
            id: 1,
            agency_name: 'Test Agency',
            tags: ['tag1', 'tag2'], // Already array
            agency_contacts: []
        };
        const output = formatAgency(input);
        expect(output.tags).toEqual(['tag1', 'tag2']);
    });

    test('should parse stringified tags', () => {
        const input = {
            id: 1,
            agency_name: 'Test',
            tags: '["tag1"]',
            agency_contacts: []
        };
        const output = formatAgency(input);
        expect(output.tags).toEqual(['tag1']);
    });
  });

  describe('service', () => {
    describe('getAllAgencies', () => {
      test('should filter for Sales role', async () => {
        mockFindMany.mockResolvedValue([]);
        
        await getAllAgencies('Sales', 'Bob');
        
        expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
          where: { account_manager: 'Bob' },
          include: { agency_contacts: true }
        }));
      });

      test('should return all for Admin role', async () => {
        mockFindMany.mockResolvedValue([]);
        await getAllAgencies('Admin', 'Alice');
        expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
          where: {},
          include: { agency_contacts: true }
        }));
      });
    });

    describe('getAgencyById', () => {
      test('should return agency by id', async () => {
        mockFindUnique.mockResolvedValue({ id: 1 });
        await getAgencyById(1);
        expect(mockFindUnique).toHaveBeenCalledWith({
          where: { id: 1 },
          include: { agency_contacts: true }
        });
      });
    });

    describe('createAgency', () => {
      test('should create new agency with all fields', async () => {
        const input = {
          agencyName: 'New Agency',
          shortName: 'NA',
          accountManager: 'Alice',
          type: 'Organization',
          partnershipStatus: 'Active',
          agentLevel: 'Gold',
          employeeCount: 100,
          tags: ['tag1'],
          logo: 'logo.png'
        };
        
        mockCreate.mockResolvedValue({ id: 1, agency_name: 'New Agency' });
        
        await createAgency(input, 'User1');
        
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
          data: expect.objectContaining({
            agency_name: 'New Agency',
            short_name: 'NA',
            account_manager: 'Alice',
            type: 'Organization',
            partnership_status: 'Active',
            agent_level: 'Gold',
            employee_count: 100,
            tags: ['tag1'],
            logo: 'logo.png'
          })
        }));
        expect(mockLogAction).toHaveBeenCalled();
      });

      test('should use defaults', async () => {
        const input = { companyName: 'Company' };
        mockCreate.mockResolvedValue({ id: 1 });
        
        await createAgency(input, 'User1');
        
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
          data: expect.objectContaining({
            agency_name: 'Company',
            type: 'Organization',
            partnership_status: 'Negotiating',
            agent_level: 'Personal',
            tags: []
          })
        }));
      });
    });

    describe('updateAgency', () => {
      test('should update agency name from agencyName', async () => {
        const input = { agencyName: 'Updated Name' };
        mockUpdate.mockResolvedValue({ id: 1, agency_name: 'Updated Name' });
        await updateAgency(1, input, 'User1');
        expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ agency_name: 'Updated Name' })
        }));
      });

      test('should update agency name from companyName', async () => {
         const input = { companyName: 'Updated Company' };
         mockUpdate.mockResolvedValue({ id: 1, agency_name: 'Updated Company' });
         await updateAgency(1, input, 'User1');
         expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
             data: expect.objectContaining({ agency_name: 'Updated Company' })
         }));
       });

       test('should update agency with all fields', async () => {
        const input = {
            agencyName: 'Updated',
            type: 'Partner',
            partnershipStatus: 'Active',
            agentLevel: 'Gold',
            tags: ['t2']
        };
        mockUpdate.mockResolvedValue({ id: 1 });
        
        await updateAgency(1, input, 'User1');
        
        expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                type: 'Partner',
                partnership_status: 'Active',
                agent_level: 'Gold',
                tags: ['t2']
            })
        }));
      });
     });

    describe('deleteAgency', () => {
      test('should delete agency if found', async () => {
        mockFindUnique.mockResolvedValue({ id: 1, agency_name: 'Del' });
        mockDelete.mockResolvedValue({ id: 1 });
        
        const res = await deleteAgency(1, 'User1');
        
        expect(res).toBe(true);
        expect(mockDelete).toHaveBeenCalledWith({ where: { id: 1 } });
        expect(mockLogAction).toHaveBeenCalled();
      });

      test('should return false if not found', async () => {
        mockFindUnique.mockResolvedValue(null);
        const res = await deleteAgency(99, 'User1');
        expect(res).toBe(false);
        expect(mockDelete).not.toHaveBeenCalled();
      });
    });

    describe('createAgencyContact', () => {
      test('should create contact and ensure channel', async () => {
        const input = {
          name: 'John',
          email: 'john@example.com',
          phone: '1234567890',
          communicationChannel: 'Email'
        };
        
        mockCreate.mockResolvedValue({ id: 10 });
        
        await createAgencyContact(1, input);
        
        expect(mockUpsert).toHaveBeenCalledWith({
          where: { name: 'Email' },
          update: {},
          create: { name: 'Email' }
        });
        
        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
          data: expect.objectContaining({
            agency_id: 1,
            email: 'encrypted_john@example.com'
          })
        }));
      });

      test('should create contact without channel', async () => {
        const input = { name: 'John' }; // No communicationChannel
        await createAgencyContact(1, input);
        expect(mockUpsert).not.toHaveBeenCalled();
      });

      test('should handle ensureChannel error', async () => {
        mockUpsert.mockRejectedValueOnce(new Error('DB Error'));
        const input = { communicationChannel: 'Error' };
        
        // Should not throw
        await createAgencyContact(1, input);
        
        expect(mockUpsert).toHaveBeenCalled();
      });
    });

    describe('updateAgencyContact', () => {
      test('should update contact', async () => {
        const input = { name: 'Jane', communicationChannel: 'Slack' };
        mockUpdate.mockResolvedValue({ id: 10 });
        
        await updateAgencyContact(10, input, 'User1');
        
        expect(mockUpsert).toHaveBeenCalledWith({
          where: { name: 'Slack' },
          update: {},
          create: { name: 'Slack' }
        });
        
        expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
          where: { id: 10 },
          data: expect.objectContaining({ name: 'Jane' })
        }));
        expect(mockLogAction).toHaveBeenCalled();
      });
    });

    describe('deleteAgencyContact', () => {
      test('should delete contact if found', async () => {
        mockFindUnique.mockResolvedValue({ id: 10, name: 'Del' });
        const res = await deleteAgencyContact(10, 'User1');
        expect(res).toBe(true);
        expect(mockDelete).toHaveBeenCalledWith({ where: { id: 10 } });
      });

      test('should return false if not found', async () => {
        mockFindUnique.mockResolvedValue(null);
        const res = await deleteAgencyContact(99, 'User1');
        expect(res).toBe(false);
      });
    });
  });
});
