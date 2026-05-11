/**
 * E2E Integration Tests for Invoices Module
 *
 * These tests use REAL database and call REAL service code.
 * They verify actual state changes via the invoice service layer.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npx jest modules/invoices/invoice.e2e.test.js --no-coverage
 */

import { randomUUID } from 'crypto';
import pool from '../../db.js';
import * as invoiceService from './invoice.service.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Invoices E2E - Real Service Tests', () => {
  let tenantId;
  let userId;

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await pool.query(
      `INSERT INTO tenants (id, name, slug, key_shard_1) VALUES (?, ?, ?, ?)`,
      [tenantId, 'Test Tenant', `test-tenant-${Date.now()}`, '0'.repeat(64)]
    );

    // Create team
    const [teamResult] = await pool.query(
      `INSERT INTO teams (name, tenant_id) VALUES (?, ?)`,
      ['Test Team', tenantId]
    );
    const teamId = teamResult.insertId;

    // Create manager
    const [managerResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no, manager_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, 'Manager', `manager-${Date.now()}@example.com`, teamId, 'MGR001', null]
    );
    const managerUserId = Number(managerResult.insertId);

    // Create regular user
    const [userResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no, manager_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, 'Test User', `test-${Date.now()}@example.com`, teamId, 'EMP001', managerUserId]
    );
    userId = Number(userResult.insertId);
  });

  afterAll(async () => {
    // Clean up in reverse dependency order
    await pool.query(`DELETE FROM invoices WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM teams WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    await pool.end();
  });

  // ========== TEST: Create Invoice via Service ==========
  describe('Create Invoice', () => {
    it('creates invoice with required fields via service', async () => {
      const invoiceNumber = `INV-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const result = await invoiceService.createInvoice({
        user_id: userId,
        invoice_number: invoiceNumber,
        file_name: 'invoice.pdf',
        file_path: '/invoices/test.pdf',
        file_type: 'application/pdf',
        file_size: 1024,
        amount: 1500.00,
        invoice_date: '2026-05-01',
        seller: 'Acme Corp',
        invoice_type: '增值税发票',
        city: 'Beijing',
        category: 'Travel',
        subcategory: 'Transportation'
      }, tenantId);

      expect(result.id).toBeDefined();
      expect(result.invoice_number).toBe(invoiceNumber);

      // Verify in DB
      const [invoice] = await pool.query(
        `SELECT invoice_number, amount, seller, invoice_type, is_used FROM invoices WHERE id = ?`,
        [result.id]
      );
      expect(invoice[0].invoice_number).toBe(invoiceNumber);
      expect(parseFloat(invoice[0].amount)).toBe(1500.00);
      expect(invoice[0].seller).toBe('Acme Corp');
      expect(invoice[0].invoice_type).toBe('增值税发票');
    });

    it('creates invoice with MD5 hash via service', async () => {
      const invoiceNumber = `INV-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const md5 = 'd41d8cd98f00b204e9800998ecf8427e';

      const result = await invoiceService.createInvoice({
        user_id: userId,
        invoice_number: invoiceNumber,
        file_name: 'test.pdf',
        file_path: '/invoices/test.pdf',
        md5,
        amount: 500.00,
        invoice_date: '2026-05-01'
      }, tenantId);

      expect(result.id).toBeDefined();

      // Verify in DB
      const [invoice] = await pool.query(
        `SELECT md5, is_used FROM invoices WHERE id = ?`,
        [result.id]
      );
      expect(invoice[0].md5).toBe(md5);
    });
  });

  // ========== TEST: Get Invoices via Service ==========
  describe('Get Invoices', () => {
    it('retrieves invoices for a user', async () => {
      const result = await invoiceService.getInvoices(userId, {}, tenantId);

      expect(Array.isArray(result)).toBe(true);
    });

    it('filters invoices by status', async () => {
      const result = await invoiceService.getInvoices(userId, { used: false }, tenantId);

      for (const invoice of result) {
        expect(invoice.is_used).toBe(0);
      }
    });
  });

  // ========== TEST: Update Invoice via Service ==========
  describe('Invoice Update', () => {
    let invoiceId;

    beforeEach(async () => {
      const invoiceNumber = `INV-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const result = await invoiceService.createInvoice({
        user_id: userId,
        invoice_number: invoiceNumber,
        file_name: 'invoice.pdf',
        file_path: '/invoices/test.pdf',
        amount: 100.00,
        invoice_date: '2026-05-01',
        category: 'Travel'
      }, tenantId);
      invoiceId = result.id;
    });

    it('updates invoice amount and category via service', async () => {
      await invoiceService.updateInvoice(invoiceId, userId, {
        amount: 200.00,
        category: 'Meals',
        subcategory: 'Business Meals'
      }, tenantId);

      const [invoice] = await pool.query(
        `SELECT amount, category, subcategory FROM invoices WHERE id = ?`,
        [invoiceId]
      );
      expect(parseFloat(invoice[0].amount)).toBe(200.00);
      expect(invoice[0].category).toBe('Meals');
      expect(invoice[0].subcategory).toBe('Business Meals');
    });
  });

  // ========== TEST: Mark Invoice as Used via Service ==========
  describe('Invoice Status Changes', () => {
    let invoiceId;

    beforeEach(async () => {
      const invoiceNumber = `INV-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const result = await invoiceService.createInvoice({
        user_id: userId,
        invoice_number: invoiceNumber,
        file_name: 'invoice.pdf',
        file_path: '/invoices/test.pdf',
        amount: 200.00,
        invoice_date: '2026-05-01'
      }, tenantId);
      invoiceId = result.id;
    });

    it('marks invoice as used via service', async () => {
      await invoiceService.markInvoiceAsUsed(invoiceId, userId, true, null, tenantId);

      const [invoice] = await pool.query(
        `SELECT is_used FROM invoices WHERE id = ?`,
        [invoiceId]
      );
      expect(invoice[0].is_used).toBe(1);
    });
  });

  // ========== TEST: Invoice Stats via Service ==========
  describe('Invoice Stats', () => {
    it('calculates invoice statistics via service', async () => {
      const stats = await invoiceService.getInvoiceStats(userId, tenantId);

      expect(stats).toBeDefined();
      expect(typeof stats.total).toBe('number');
      expect(typeof stats.used).toBe('number');
      expect(typeof stats.unused).toBe('number');
    });
  });

  // ========== TEST: Invoice Deduplication ==========
  describe('Invoice Deduplication', () => {
    it('rejects duplicate MD5 via service', async () => {
      const md5 = 'dup-md5-' + Date.now();
      const invoiceNumber1 = `INV-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const invoiceNumber2 = `INV-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      // Create first invoice
      await invoiceService.createInvoice({
        user_id: userId,
        invoice_number: invoiceNumber1,
        file_name: 'invoice1.pdf',
        file_path: '/invoices/invoice1.pdf',
        md5,
        amount: 100.00,
        invoice_date: '2026-05-01'
      }, tenantId);

      // Try to create second invoice with same MD5
      await expect(
        invoiceService.createInvoice({
          user_id: userId,
          invoice_number: invoiceNumber2,
          file_name: 'invoice2.pdf',
          file_path: '/invoices/invoice2.pdf',
          md5,
          amount: 200.00,
          invoice_date: '2026-05-01'
        }, tenantId)
      ).rejects.toThrow();
    });

    it('rejects duplicate invoice number via service', async () => {
      const invoiceNumber = `INV-DUP-${Date.now()}`;

      // Create first invoice
      await invoiceService.createInvoice({
        user_id: userId,
        invoice_number: invoiceNumber,
        file_name: 'invoice1.pdf',
        file_path: '/invoices/invoice1.pdf',
        amount: 100.00,
        invoice_date: '2026-05-01'
      }, tenantId);

      // Try to create second invoice with same number
      await expect(
        invoiceService.createInvoice({
          user_id: userId,
          invoice_number: invoiceNumber,
          file_name: 'invoice2.pdf',
          file_path: '/invoices/invoice2.pdf',
          amount: 200.00,
          invoice_date: '2026-05-01'
        }, tenantId)
      ).rejects.toThrow();
    });
  });
});
