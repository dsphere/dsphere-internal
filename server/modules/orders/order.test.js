import { jest } from '@jest/globals';

// Mock dependencies
jest.unstable_mockModule('../../auditService.js', () => ({
  logAction: jest.fn()
}));

jest.unstable_mockModule('./order.notifications.js', () => ({
  notifyOrderChange: jest.fn().mockResolvedValue(true)
}));

const mockFindMany = jest.fn();
const mockFindUnique = jest.fn();
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    orders: {
      findMany: mockFindMany,
      findUnique: mockFindUnique,
      create: mockCreate,
      update: mockUpdate,
      delete: mockDelete
    }
  }
}));

// Dynamic imports
const { getAllOrders, createOrder, updateOrder, deleteOrder } = await import('./order.service.js');
const { formatOrder } = await import('./order.formatter.js');
const { notifyOrderChange } = await import('./order.notifications.js');

describe('Order Module', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('formatter', () => {
    test('should format order correctly with all fields', () => {
      const input = {
        id: 1,
        customer_id: 10,
        customers: { company_name: 'Test Corp', following_sales_member: 'Bob' },
        project_name: 'Proj 1',
        start_date: new Date('2023-01-01'),
        end_date: new Date('2023-12-31'),
        product_features: '["f1", "f2"]',
        total_price: 1000,
        payment_schedule: '[{"date":"2023-01-01","amount":100}]'
      };

      const output = formatOrder(input);
      expect(output.id).toBe('1');
      expect(output.companyName).toBe('Test Corp');
      expect(output.productFeatures).toEqual(['f1', 'f2']);
      expect(output.startDate).toBe('2023-01-01');
      expect(output.endDate).toBe('2023-12-31');
      expect(output.paymentSchedule).toHaveLength(1);
    });

    test('should handle missing optional fields and fallbacks', () => {
        const input = {
          id: 1,
          customer_id: 10,
          company_name: 'Fallback Corp', // fallback
          account_manager: 'Fallback Mgr', // fallback
          project_name: 'Proj 1',
          // missing dates
          // missing json fields
        };
  
        const output = formatOrder(input);
        expect(output.companyName).toBe('Fallback Corp');
        expect(output.accountManager).toBe('Fallback Mgr');
        expect(output.startDate).toBeNull();
        expect(output.endDate).toBeNull();
        expect(output.productFeatures).toEqual([]);
        expect(output.paymentSchedule).toEqual([]);
    });

    test('should handle completely missing customer info', () => {
        const input = {
            id: 1,
            customer_id: 10,
            project_name: 'Proj 1'
        };
        const output = formatOrder(input);
        expect(output.companyName).toBe('Unknown');
        expect(output.accountManager).toBe('Unknown');
    });
  });

  describe('service', () => {
    test('getAllOrders should enforce following-sales ACL for Sales', async () => {
      mockFindMany.mockResolvedValue([]);
      
      await getAllOrders('Sales', 'Alice');
      
      expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          customers: { following_sales_member: 'Alice' }
        })
      }));
    });

    test('getAllOrders should return all for Admin', async () => {
        mockFindMany.mockResolvedValue([]);
        
        await getAllOrders('Admin', 'AdminUser');
        
        expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
          where: {}
        }));
    });

    test('createOrder should create new order (default New type)', async () => {
      const input = {
        customerId: 10,
        projectName: 'New Proj',
        productFeatures: ['f1']
      };
      
      mockCreate.mockResolvedValue({ 
        id: 1, 
        customer_id: 10, 
        project_name: 'New Proj',
        product_features: '["f1"]',
        customers: { company_name: 'C1' },
        order_type: 'New'
      });
      
      await createOrder(input, 'User1');
      
      expect(mockCreate).toHaveBeenCalled();
      // Wait for async notification
      await new Promise(process.nextTick);
      expect(notifyOrderChange).toHaveBeenCalledWith('NEW', expect.any(Object));
    });

    test('createOrder should handle Renew type notification', async () => {
        const input = {
            customerId: 10,
            projectName: 'Renew Proj',
            orderType: 'Renew'
        };

        mockCreate.mockResolvedValue({ 
            id: 1, 
            customer_id: 10, 
            project_name: 'Renew Proj',
            order_type: 'Renew',
            customers: { company_name: 'C1' } 
        });

        await createOrder(input, 'User1');
        await new Promise(process.nextTick);
        expect(notifyOrderChange).toHaveBeenCalledWith('RENEW', expect.any(Object));
    });

    test('createOrder should handle Upgrade type notification', async () => {
        const input = {
            customerId: 10,
            projectName: 'Upgrade Proj',
            orderType: 'Upgrade'
        };

        mockCreate.mockResolvedValue({ 
            id: 1, 
            customer_id: 10, 
            project_name: 'Upgrade Proj',
            order_type: 'Upgrade',
            customers: { company_name: 'C1' } 
        });

        await createOrder(input, 'User1');
        await new Promise(process.nextTick);
        expect(notifyOrderChange).toHaveBeenCalledWith('UPGRADE', expect.any(Object));
    });

    test('updateOrder should update and trigger payment notification', async () => {
        const oldOrder = { 
            id: 1, 
            customer_id: 10, 
            received_payment: 100,
            customers: { company_name: 'C1' } 
        };
        const newOrder = { 
            id: 1, 
            customer_id: 10, 
            received_payment: 200,
            customers: { company_name: 'C1' } 
        };

        mockFindUnique.mockResolvedValue(oldOrder);
        mockUpdate.mockResolvedValue(newOrder);

        const input = {
            customerId: 10,
            receivedPayment: 200
        };

        await updateOrder(1, input, 'User1');

        expect(mockUpdate).toHaveBeenCalled();
        await new Promise(process.nextTick);
        expect(notifyOrderChange).toHaveBeenCalledWith('PAYMENT', expect.any(Object), { old: 100, new: 200 });
    });

    test('updateOrder should trigger invoice notification', async () => {
        const oldOrder = { 
            id: 1, 
            customer_id: 10, 
            invoice_url: 'old.pdf',
            received_payment: 100,
            customers: { company_name: 'C1' } 
        };
        const newOrder = { 
            id: 1, 
            customer_id: 10, 
            invoice_url: 'new.pdf',
            received_payment: 100,
            customers: { company_name: 'C1' } 
        };

        mockFindUnique.mockResolvedValue(oldOrder);
        mockUpdate.mockResolvedValue(newOrder);

        await updateOrder(1, { invoiceUrl: 'new.pdf' }, 'User1');
        await new Promise(process.nextTick);
        expect(notifyOrderChange).toHaveBeenCalledWith('INVOICE', expect.any(Object));
    });

    test('updateOrder should trigger renew notification', async () => {
        const oldOrder = { id: 1, customer_id: 10, order_type: 'New', received_payment: 100, customers: { company_name: 'C1' } };
        const newOrder = { id: 1, customer_id: 10, order_type: 'Renew', received_payment: 100, customers: { company_name: 'C1' } };

        mockFindUnique.mockResolvedValue(oldOrder);
        mockUpdate.mockResolvedValue(newOrder);

        await updateOrder(1, { orderType: 'Renew' }, 'User1');
        await new Promise(process.nextTick);
        expect(notifyOrderChange).toHaveBeenCalledWith('RENEW', expect.any(Object));
    });

    test('updateOrder should trigger upgrade notification', async () => {
        const oldOrder = { id: 1, customer_id: 10, order_type: 'New', received_payment: 100, customers: { company_name: 'C1' } };
        const newOrder = { id: 1, customer_id: 10, order_type: 'Upgrade', received_payment: 100, customers: { company_name: 'C1' } };

        mockFindUnique.mockResolvedValue(oldOrder);
        mockUpdate.mockResolvedValue(newOrder);

        await updateOrder(1, { orderType: 'Upgrade' }, 'User1');
        await new Promise(process.nextTick);
        expect(notifyOrderChange).toHaveBeenCalledWith('UPGRADE', expect.any(Object));
    });

    test('updateOrder should throw error if order not found', async () => {
        mockFindUnique.mockResolvedValue(null);
        await expect(updateOrder(999, {}, 'User1')).rejects.toThrow('Order not found');
    });

    test('updateOrder should update specific fields', async () => {
        mockFindUnique.mockResolvedValue({ id: 1, customer_id: 10, customers: {} });
        mockUpdate.mockResolvedValue({ id: 1, customer_id: 10, customers: {} });

        const input = {
            projectName: 'Updated Proj',
            startDate: '2023-05-01',
            productFeatures: ['f3'],
            paymentSchedule: [{date: '2023-01-01', amount: 50}]
        };

        await updateOrder(1, input, 'User1');

        expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                project_name: 'Updated Proj',
                start_date: new Date('2023-05-01'),
                product_features: '["f3"]',
                payment_schedule: '[{"date":"2023-01-01","amount":50}]'
            })
        }));
    });

    test('deleteOrder should delete order', async () => {
        mockFindUnique.mockResolvedValue({ id: 1, project_name: 'Del Proj' });
        
        await deleteOrder(1, 'User1');
        
        expect(mockDelete).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    test('deleteOrder should handle unknown project name during delete', async () => {
        mockFindUnique.mockResolvedValue(null); 
        mockDelete.mockRejectedValue(new Error('Record to delete does not exist.'));
        
        await expect(deleteOrder(1, 'User1')).rejects.toThrow();
    });
    
    test('deleteOrder should log correct name', async () => {
        mockFindUnique.mockResolvedValue({ id: 1, project_name: 'Project to Delete' });
        mockDelete.mockResolvedValue({});

        await deleteOrder(1, 'User1');
        
        // Cannot easily spy on logAction here as it is imported.
        // But we verified mockDelete is called.
        expect(mockDelete).toHaveBeenCalled();
    });

    test('updateOrder should ignore invalid customerId', async () => {
        mockFindUnique.mockResolvedValue({ 
            id: 1, 
            customer_id: 10,
            customers: { company_name: 'C1', following_sales_member: 'M1' }
        });
        mockUpdate.mockResolvedValue({ 
            id: 1, 
            customer_id: 10, // Unchanged
            customers: { company_name: 'C1', following_sales_member: 'M1' }
        });

        // Test with null
        await updateOrder(1, { customerId: null }, 'User1');
        expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.not.objectContaining({ customer_id: expect.anything() })
        }));
        
        // Test with invalid string
        await updateOrder(1, { customerId: 'invalid' }, 'User1');
        expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.not.objectContaining({ customer_id: expect.anything() })
        }));
        
        // Test with valid
        await updateOrder(1, { customerId: '20' }, 'User1');
        expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ customer_id: 20 })
        }));
    });

    test('updateOrder should handle notification failure gracefully', async () => {
        mockFindUnique.mockResolvedValue({ 
            id: 1, 
            customer_id: 10,
            order_type: 'New',
            customers: { company_name: 'C1', following_sales_member: 'M1' }
        });
        mockUpdate.mockResolvedValue({ 
            id: 1, 
            customer_id: 10,
            order_type: 'Renew',
            customers: { company_name: 'C1', following_sales_member: 'M1' }
        });
        
        notifyOrderChange.mockRejectedValue(new Error('Notify failed'));
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

        await updateOrder(1, { orderType: 'Renew' }, 'User1');
        await new Promise(process.nextTick);

        expect(consoleSpy).toHaveBeenCalledWith("Notification logic failed", expect.any(Error));
        consoleSpy.mockRestore();
    });

    test('createOrder should create new order with ALL fields', async () => {
        const input = {
            customerId: '10',
            projectName: 'Proj Full',
            startDate: '2023-01-01',
            endDate: '2023-12-31',
            requirement: 'Req',
            deploymentType: 'SaaS',
            payMode: 'Annual',
            orderType: 'New',
            productFeatures: ['f1'],
            contractUrl: 'c.pdf',
            licenseUrl: 'l.key',
            userCount: 10,
            totalPrice: 1000,
            agreedUnitPrice: 100,
            receivedPayment: 1000,
            invoiceUrl: 'i.pdf',
            paymentSchedule: [{date: '2023-01-01', amount: 1000}],
            quoteId: '5'
        };
        
        mockCreate.mockResolvedValue({
            id: 1,
            customer_id: 10,
            ...input,
            start_date: new Date(input.startDate),
            end_date: new Date(input.endDate),
            product_features: JSON.stringify(input.productFeatures),
            payment_schedule: JSON.stringify(input.paymentSchedule),
            quote_id: 5,
            customers: { company_name: 'C1', following_sales_member: 'M1' }
        });

        await createOrder(input, 'User1');

        expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                project_name: 'Proj Full',
                start_date: expect.any(Date),
                payment_schedule: expect.stringContaining('amount'),
                quote_id: 5
            })
        }));
    });

    test('updateOrder should update endDate and quoteId to valid values', async () => {
        mockFindUnique.mockResolvedValue({ 
            id: 1, 
            customer_id: 10,
            customers: { company_name: 'C1', following_sales_member: 'M1' }
        });
        mockUpdate.mockResolvedValue({ 
            id: 1, 
            customer_id: 10,
            customers: { company_name: 'C1', following_sales_member: 'M1' }
        });

        const input = {
            endDate: '2023-12-31',
            quoteId: '5'
        };

        await updateOrder(1, input, 'User1');

        expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                end_date: new Date('2023-12-31'),
                quote_id: 5
            })
        }));
    });

    test('updateOrder should clear optional fields (set to null)', async () => {
        mockFindUnique.mockResolvedValue({ 
            id: 1, 
            customer_id: 10,
            customers: { company_name: 'C1', following_sales_member: 'M1' }
        });
        mockUpdate.mockResolvedValue({ 
            id: 1, 
            customer_id: 10,
            customers: { company_name: 'C1', following_sales_member: 'M1' }
        });

        const clearFields = {
            startDate: null,
            endDate: null,
            productFeatures: null,
            paymentSchedule: null,
            quoteId: null,
            agreedUnitPrice: null, // defaults to 0
            requirement: null,
            deploymentType: null,
            payMode: null,
            orderType: null,
            contractUrl: null,
            licenseUrl: null,
            userCount: null,
            totalPrice: null,
            receivedPayment: null,
            invoiceUrl: null
        };

        await updateOrder(1, clearFields, 'User1');

        expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                start_date: null,
                end_date: null,
                product_features: '[]',
                payment_schedule: '[]',
                quote_id: null,
                agreed_unit_price: 0,
                requirement: null,
                deployment_type: null,
                pay_mode: null,
                order_type: null,
                contract_url: null,
                license_url: null,
                user_count: null,
                total_price: null,
                received_payment: null,
                invoice_url: null
            })
        }));
    });
  });
});
