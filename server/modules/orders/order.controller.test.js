import { jest } from '@jest/globals';

const mockOrderService = {
  getAllOrders: jest.fn(),
  createOrder: jest.fn(),
  updateOrder: jest.fn(),
  deleteOrder: jest.fn(),
};
const mockSalesFinanceAcl = {
  canAccessFinancialCustomer: jest.fn()
};

jest.unstable_mockModule('./order.service.js', () => mockOrderService);
jest.unstable_mockModule('../sales_finance/salesFinance.acl.js', () => mockSalesFinanceAcl);

const orderController = await import('./order.controller.js');

describe('Order Controller', () => {
  let req, res;

  beforeEach(() => {
    req = {
      headers: {
        'x-user-name': 'TestUser',
        'x-user-role': 'Admin'
      },
      params: {},
      body: {},
      auth: { pageAccess: [] }
    };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    };
    jest.clearAllMocks();
  });

  describe('getAllOrders', () => {
    it('should return orders', async () => {
      const mockOrders = [{ id: 1 }];
      mockOrderService.getAllOrders.mockResolvedValue(mockOrders);
      mockSalesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(true);

      await orderController.getAllOrders(req, res);

      expect(mockOrderService.getAllOrders).toHaveBeenCalledWith('Admin', 'TestUser', {}, false);
      expect(res.json).toHaveBeenCalledWith(mockOrders);
    });

    it('should handle errors', async () => {
      mockOrderService.getAllOrders.mockRejectedValue(new Error('DB Error'));
      mockSalesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(true);
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await orderController.getAllOrders(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch orders' });
      consoleSpy.mockRestore();
    });

    it('should return 403 for unauthorized customer scoped access', async () => {
      req.params.customerId = '123';
      mockSalesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(false);

      await orderController.getAllOrders(req, res);

      expect(mockOrderService.getAllOrders).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
    });
  });

  describe('createOrder', () => {
    it('should create order', async () => {
      req.body = { title: 'New Order', customerId: '10' };
      const mockOrder = { id: 1, title: 'New Order' };
      mockOrderService.createOrder.mockResolvedValue(mockOrder);
      mockSalesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(true);

      await orderController.createOrder(req, res);

      expect(mockSalesFinanceAcl.canAccessFinancialCustomer).toHaveBeenCalledWith({
        userRole: 'Admin',
        userName: 'TestUser',
        customerId: '10',
        isFullAccess: false
      });
      expect(mockOrderService.createOrder).toHaveBeenCalledWith({ title: 'New Order', customerId: '10' }, 'TestUser');
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(mockOrder);
    });

    it('should use System as default user', async () => {
        delete req.headers['x-user-name'];
        req.body = { title: 'New Order', customerId: '10' };
        mockSalesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(true);
        mockOrderService.createOrder.mockResolvedValue({});
  
        await orderController.createOrder(req, res);
        expect(mockOrderService.createOrder).toHaveBeenCalledWith(expect.any(Object), 'System');
    });

    it('should return 403 when create customer access is denied', async () => {
      req.body = { title: 'New Order', customerId: '10' };
      mockSalesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(false);

      await orderController.createOrder(req, res);

      expect(mockOrderService.createOrder).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
    });

    it('should handle errors', async () => {
      mockOrderService.createOrder.mockRejectedValue(new Error('DB Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await orderController.createOrder(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create order' });
      consoleSpy.mockRestore();
    });
  });

  describe('updateOrder', () => {
    it('should update order', async () => {
      req.params.id = '1';
      req.body = { title: 'Updated', customerId: '10' };
      const mockOrder = { id: 1, title: 'Updated' };
      mockOrderService.updateOrder.mockResolvedValue(mockOrder);
      mockSalesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(true);

      await orderController.updateOrder(req, res);

      expect(mockSalesFinanceAcl.canAccessFinancialCustomer).toHaveBeenCalledWith({
        userRole: 'Admin',
        userName: 'TestUser',
        customerId: '10',
        isFullAccess: false
      });
      expect(mockOrderService.updateOrder).toHaveBeenCalledWith('1', { title: 'Updated', customerId: '10' }, 'TestUser', 'Admin', false);
      expect(res.json).toHaveBeenCalledWith(mockOrder);
    });

    it('should use System as default user', async () => {
        delete req.headers['x-user-name'];
        req.params.id = '1';
        req.body = { customerId: '10' };
        mockSalesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(true);
        mockOrderService.updateOrder.mockResolvedValue({});
  
        await orderController.updateOrder(req, res);
        expect(mockOrderService.updateOrder).toHaveBeenCalledWith('1', expect.any(Object), 'System', 'Admin', false);
    });

    it('should return 403 when update customer access is denied', async () => {
      req.params.id = '1';
      req.body = { customerId: '10' };
      mockSalesFinanceAcl.canAccessFinancialCustomer.mockResolvedValue(false);

      await orderController.updateOrder(req, res);

      expect(mockOrderService.updateOrder).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
    });

    it('should handle Order not found error', async () => {
      req.params.id = '1';
      mockOrderService.updateOrder.mockRejectedValue(new Error('Order not found'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await orderController.updateOrder(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'Order not found' });
      consoleSpy.mockRestore();
    });

    it('should handle generic errors', async () => {
      req.params.id = '1';
      mockOrderService.updateOrder.mockRejectedValue(new Error('DB Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await orderController.updateOrder(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update order' });
      consoleSpy.mockRestore();
    });

    it('should map Unauthorized to 403', async () => {
      req.params.id = '1';
      mockOrderService.updateOrder.mockRejectedValue(new Error('Unauthorized'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await orderController.updateOrder(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
      consoleSpy.mockRestore();
    });
  });

  describe('deleteOrder', () => {
    it('should delete order', async () => {
      req.params.id = '1';
      mockOrderService.deleteOrder.mockResolvedValue();

      await orderController.deleteOrder(req, res);

      expect(mockOrderService.deleteOrder).toHaveBeenCalledWith('1', 'TestUser', 'Admin', false);
      expect(res.json).toHaveBeenCalledWith({ message: 'Order deleted successfully' });
    });

    it('should use System as default user', async () => {
        delete req.headers['x-user-name'];
        req.params.id = '1';
        mockOrderService.deleteOrder.mockResolvedValue();
  
        await orderController.deleteOrder(req, res);
  
        expect(mockOrderService.deleteOrder).toHaveBeenCalledWith('1', 'System', 'Admin', false);
    });

    it('should handle errors', async () => {
      req.params.id = '1';
      mockOrderService.deleteOrder.mockRejectedValue(new Error('DB Error'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await orderController.deleteOrder(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete order' });
      consoleSpy.mockRestore();
    });

    it('should map Order not found to 404', async () => {
      req.params.id = '1';
      mockOrderService.deleteOrder.mockRejectedValue(new Error('Order not found'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await orderController.deleteOrder(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'Order not found' });
      consoleSpy.mockRestore();
    });

    it('should map Unauthorized to 403', async () => {
      req.params.id = '1';
      mockOrderService.deleteOrder.mockRejectedValue(new Error('Unauthorized'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await orderController.deleteOrder(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
      consoleSpy.mockRestore();
    });
  });
});
