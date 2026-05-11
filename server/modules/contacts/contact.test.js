
import { jest } from '@jest/globals';

// Mock dependencies
jest.unstable_mockModule('../../encryption.js', () => ({
  encrypt: (val) => val ? `encrypted_${val}` : null,
  decrypt: (val) => val ? `decrypted_${val}` : null
}));

jest.unstable_mockModule('../../auditService.js', () => ({
  logAction: jest.fn()
}));

const mockFindUnique = jest.fn();
const mockFindFirst = jest.fn();
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
const mockUpsert = jest.fn();
const mockTransaction = jest.fn((callback) => callback({
  customers: { findFirst: mockFindFirst },
  contacts: { create: mockCreate },
  communication_channels: { upsert: mockUpsert }
}));

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    contacts: {
      findUnique: mockFindUnique,
      update: mockUpdate,
      delete: mockDelete,
      create: mockCreate
    },
    customers: {
      findFirst: mockFindFirst
    },
    communication_channels: {
      upsert: mockUpsert
    },
    $transaction: mockTransaction
  }
}));

// Dynamic imports
const { updateContact, batchCreateContacts, deleteContact } = await import('./contact.service.js');

describe('Contact Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('updateContact', () => {
    test('should update contact and encrypt sensitive data', async () => {
      const input = {
        name: 'Updated Name',
        email: 'new@example.com',
        phone: '9876543210',
        communicationChannel: 'Email'
      };

      mockUpdate.mockResolvedValue({});
      
      await updateContact(1, input, 'User1');
      
      expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { name: 'Email' }
      }));
      
      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 1 },
        data: expect.objectContaining({
          name: 'Updated Name',
          email: 'encrypted_new@example.com'
        })
      }));
    });

    test('should update contact without channel', async () => {
        const input = {
            name: 'No Channel'
        };
        mockUpdate.mockResolvedValue({});
        await updateContact(1, input, 'User1');
        expect(mockUpsert).not.toHaveBeenCalled();
    });

    test('should reject followingMember update for non-admin', async () => {
      const input = {
        name: 'Updated Name',
        email: 'new@example.com',
        phone: '9876543210',
        followingMember: 'Alice'
      };
      await expect(updateContact(1, input, 'User1', 'Sales', false)).rejects.toMatchObject({
        statusCode: 403
      });
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    test('should allow followingMember update for admin', async () => {
      const input = {
        name: 'Updated Name',
        email: 'new@example.com',
        phone: '9876543210',
        followingMember: 'Alice'
      };
      mockUpdate.mockResolvedValue({ following_member: 'Alice' });

      await updateContact(1, input, 'Admin1', 'Admin', true);

      const updateArg = mockUpdate.mock.calls[0][0];
      expect(updateArg.data.following_member).toBe('Alice');
    });
  });

  describe('batchCreateContacts', () => {
    test('should process batch contacts correctly', async () => {
      const contacts = [
        { name: 'C1', companyName: 'Comp1', email: 'c1@test.com', communicationChannel: 'Email' },
        { name: 'C2', companyName: 'Comp2' } // Missing customer
      ];

      // Mock transaction behavior
      mockFindFirst
        .mockResolvedValueOnce({ id: 100 }) // Found Comp1
        .mockResolvedValueOnce(null);       // Comp2 not found

      const result = await batchCreateContacts(contacts, 'User1');

      expect(result.count).toBe(1);
      expect(result.skipped).toBe(1);
      
      expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({
          where: { name: 'Email' }
      }));

      expect(mockCreate).toHaveBeenCalledTimes(1);
      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          customer_id: 100,
          name: 'C1',
          email: 'encrypted_c1@test.com',
          communication_channel: 'Email'
        })
      }));
    });

    test('should skip contacts with missing name or companyName', async () => {
        const contacts = [
            { name: 'C1' }, // Missing companyName
            { companyName: 'Comp1' }, // Missing name
            { } // Missing both
        ];
        
        const result = await batchCreateContacts(contacts, 'User1');
        expect(result.count).toBe(0);
        expect(result.skipped).toBe(3);
        expect(mockFindFirst).not.toHaveBeenCalled();
    });

    test('should reject followingMember in batch for non-admin', async () => {
      const contacts = [
        { name: 'C1', companyName: 'Comp1', followingMember: 'Alice' }
      ];
      await expect(batchCreateContacts(contacts, 'User1', 'Sales', false)).rejects.toMatchObject({
        statusCode: 403
      });
      expect(mockCreate).not.toHaveBeenCalled();
    });
  });

  describe('deleteContact', () => {
    test('should delete contact', async () => {
      mockFindUnique.mockResolvedValue({ name: 'To Delete' });
      
      await deleteContact(1, 'User1');
      
      expect(mockDelete).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    test('should delete contact even if not found (for name log)', async () => {
        mockFindUnique.mockResolvedValue(null);
        await deleteContact(1, 'User1');
        expect(mockDelete).toHaveBeenCalledWith({ where: { id: 1 } });
    });
  });
});
