/**
 * E2E Integration Tests for HR Module
 *
 * These tests use REAL database and call REAL service code.
 * They verify actual state changes via the HR service layer.
 * The service context uses pageAccess in API permission key format.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npx jest modules/hr/hr.e2e.test.js --no-coverage
 */

import { randomUUID } from 'crypto';
import pool from '../../db.js';
import * as hrAssets from './hr.service.assets.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

// Helper to create service context with proper pageAccess format
// pageAccess must be an array of normalized permission keys like 'API_HR_EDIT'
const makeCtx = (userId, tenantId) => ({
  id: userId,
  tenantId,
  pageAccess: ['API_HR_EDIT'],  // Normalized API permission key format
  role: 'Admin',
  roles: ['ADMIN']
});

describeIfDb('HR E2E - Real Service Tests', () => {
  let tenantId;
  let userId;
  let managerUserId;
  let teamId;
  let ctx;  // Context created in beforeAll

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
    teamId = teamResult.insertId;

    // Create manager user
    const [managerResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no, manager_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, 'Manager', `manager-${Date.now()}@example.com`, teamId, 'MGR001', null]
    );
    managerUserId = Number(managerResult.insertId);

    // Create regular user with manager
    const [userResult] = await pool.query(
      `INSERT INTO users (tenant_id, name, email, team_id, employee_no, manager_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [tenantId, 'Test User', `test-${Date.now()}@example.com`, teamId, 'EMP001', managerUserId]
    );
    userId = Number(userResult.insertId);

    // Create context AFTER userId and tenantId are set
    ctx = makeCtx(userId, tenantId);
  });

  afterAll(async () => {
    // Clean up in reverse dependency order
    await pool.query(`DELETE FROM hr_asset_report WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM hr_asset_purchase_contract WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM hr_asset_certificate WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM hr_asset_software WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM hr_asset_hardware WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM hr_sick_leave_requests WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM users WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM teams WHERE tenant_id = ?`, [tenantId]);
    await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
    await pool.end();
  });

  // ========== TEST: Hardware Assets via Service ==========
  describe('Hardware Assets', () => {
    it('creates hardware asset via service', async () => {
      const result = await hrAssets.createHrAssetHardwareRecord(ctx, {
        assetNo: `HW-${Date.now()}`,
        name: 'MacBook Pro 16"',
        category: 'LAPTOP',
        assetType: 'FIXED_ASSET',
        status: 'IN_USE',
        ownerUserId: userId
      });

      expect(result.id).toBeDefined();
      expect(result.name).toBe('MacBook Pro 16"');
      expect(result.status).toBe('IN_USE');
    });

    it('rejects duplicate asset number via service', async () => {
      const assetNo = `HW-DUP-${Date.now()}`;

      // Create first
      await hrAssets.createHrAssetHardwareRecord(ctx, {
        assetNo,
        name: 'First Device',
        category: 'LAPTOP',
        assetType: 'FIXED_ASSET',
        status: 'IN_USE',
        ownerUserId: userId
      });

      // Try duplicate
      await expect(
        hrAssets.createHrAssetHardwareRecord(ctx, {
          assetNo,
          name: 'Duplicate Device',
          category: 'LAPTOP',
          assetType: 'FIXED_ASSET',
          status: 'IN_USE',
          ownerUserId: userId
        })
      ).rejects.toThrow();
    });

    it('lists hardware assets via service', async () => {
      const result = await hrAssets.getHrAssetHardwareList(ctx, { status: 'IN_USE' });

      expect(result.data).toBeDefined();
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  // ========== TEST: Software Assets via Service ==========
  describe('Software Assets', () => {
    it('creates software license via service', async () => {
      const result = await hrAssets.createHrAssetSoftwareRecord(ctx, {
        name: 'Microsoft Office 365',
        licenseType: 'SUBSCRIPTION',
        licenseKey: 'XXXXX-XXXXX-XXXXX',
        purchaseDate: '2026-01-01',
        expiryDate: '2027-01-01',
        cost: 299.99,
        costCurrency: 'CNY',
        ownerUserId: userId
      });

      expect(result.id).toBeDefined();
      expect(result.name).toBe('Microsoft Office 365');
    });

    it('lists software assets via service', async () => {
      const result = await hrAssets.getHrAssetSoftwareList(ctx, {});

      expect(result.data).toBeDefined();
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  // ========== TEST: Certificate Assets via Service ==========
  describe('Certificate Assets', () => {
    it('creates certificate asset via service', async () => {
      const result = await hrAssets.createHrAssetCertificateRecord(ctx, {
        name: 'ISO 9001 Certification',
        certificateNumber: `CERT-${Date.now()}`,
        issuer: 'ISO Organization',
        issueDate: '2026-01-15',
        expiryDate: '2029-01-15',
        ownerUserId: userId
      });

      expect(result.id).toBeDefined();
      expect(result.name).toBe('ISO 9001 Certification');
    });

    it('lists certificate assets via service', async () => {
      const result = await hrAssets.getHrAssetCertificateList(ctx, {});

      expect(result.data).toBeDefined();
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  // ========== TEST: Purchase Contracts via Service ==========
  describe('Purchase Contracts', () => {
    it('creates purchase contract via service', async () => {
      const result = await hrAssets.createHrAssetPurchaseContractRecord(ctx, {
        sellerName: 'Office Depot',
        type: 'PURCHASE',
        contractAmount: 5000.00,
        costCurrency: 'CNY',
        signingDate: '2026-05-01',
        startDate: '2026-05-01',
        endDate: '2026-12-31',
        status: 'ACTIVE',
        followingMemberId: userId
      });

      expect(result.id).toBeDefined();
      expect(result.name).toBe('Office Depot');
    });

    it('lists purchase contracts via service', async () => {
      const result = await hrAssets.getHrAssetPurchaseContractList(ctx, {});

      expect(result.data).toBeDefined();
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  // ========== TEST: Asset Reports via Service ==========
  describe('Asset Reports', () => {
    it('creates asset report via service', async () => {
      const result = await hrAssets.createHrAssetReportRecord(ctx, {
        name: 'Q1 2026 Hardware Audit',
        type: 'RECEIVED',
        date: '2026-03-31',
        preparedByUserId: userId,
        status: 'DRAFT'
      });

      expect(result.id).toBeDefined();
      expect(result.name).toBe('Q1 2026 Hardware Audit');
    });

    it('lists asset reports via service', async () => {
      const result = await hrAssets.getHrAssetReportList(ctx, {});

      expect(result.data).toBeDefined();
      expect(Array.isArray(result.data)).toBe(true);
    });
  });
});
