import * as qaService from './qa.service.js';
import { QA_INVENTORY_VALIDATION_ERRORS } from '../../shared/qaLifecycle.js';

const INVENTORY_VALIDATION_ERRORS = new Set([
    'Title is required',
    ...Object.values(QA_INVENTORY_VALIDATION_ERRORS)
]);

const resolveActorUserId = (req) =>
    req.auth?.userId
    || req.headers['x-user-id']
    || req.query?.userId
    || req.body?.userId
    || null;

const resolveTenantId = (req) =>
    req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

export const getTestCases = async (req, res) => {
    try {
        const tenantId = resolveTenantId(req);
        const result = await qaService.getTestCases({
            search: req.query.search,
            status: req.query.status,
            priority: req.query.priority,
            productLineId: req.query.productLineId,
            productPage: req.query.productPage,
            featureName: req.query.featureName,
            moduleDomain: req.query.moduleDomain,
            moduleNodeUid: req.query.moduleNodeUid,
            moduleNodePath: req.query.moduleNodePath,
            page: req.query.page,
            limit: req.query.limit
        }, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error fetching QA test cases:', error);
        res.status(500).json({ error: 'Failed to fetch test cases' });
    }
};

export const getTestCaseById = async (req, res) => {
    try {
        const testCase = await qaService.getTestCaseById(req.params.id, resolveTenantId(req));
        res.json(testCase);
    } catch (error) {
        console.error('Error fetching QA test case by id:', error);
        if (error.message === 'Test case not found') {
            return res.status(404).json({ error: 'Test case not found' });
        }
        res.status(500).json({ error: 'Failed to fetch test case' });
    }
};

export const createTestCase = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || null;
        const testCase = await qaService.createTestCase(req.body || {}, userId, resolveTenantId(req));
        res.status(201).json(testCase);
    } catch (error) {
        console.error('Error creating QA test case:', error);
        if (error.message === 'Title is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to create test case' });
    }
};

export const updateTestCase = async (req, res) => {
    try {
        const updated = await qaService.updateTestCase(req.params.id, req.body || {}, resolveTenantId(req));
        res.json(updated);
    } catch (error) {
        console.error('Error updating QA test case:', error);
        if (error.message === 'Test case not found') {
            return res.status(404).json({ error: 'Test case not found' });
        }
        if (error.message === 'Title is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to update test case' });
    }
};

export const deleteTestCase = async (req, res) => {
    try {
        await qaService.deleteTestCase(req.params.id, resolveTenantId(req));
        res.status(204).send();
    } catch (error) {
        console.error('Error deleting QA test case:', error);
        if (error.message === 'Test case not found') {
            return res.status(404).json({ error: 'Test case not found' });
        }
        res.status(500).json({ error: 'Failed to delete test case' });
    }
};

export const batchUpdateCaseStatus = async (req, res) => {
    try {
        const { ids, caseStatus } = req.body;
        const result = await qaService.batchUpdateCaseStatus(ids, caseStatus, resolveTenantId(req));
        res.json(result);
    } catch (error) {
        console.error('Error batch updating case status:', error);
        res.status(400).json({ error: error.message || 'Failed to batch update case status' });
    }
};

export const batchDeleteTestCases = async (req, res) => {
    try {
        const { ids } = req.body;
        const result = await qaService.batchDeleteTestCases(ids, resolveTenantId(req));
        res.json(result);
    } catch (error) {
        console.error('Error batch deleting test cases:', error);
        res.status(400).json({ error: error.message || 'Failed to batch delete test cases' });
    }
};

export const getDashboard = async (req, res) => {
    try {
        const dashboard = await qaService.getDashboard(resolveTenantId(req));
        res.json(dashboard);
    } catch (error) {
        console.error('Error fetching QA dashboard:', error);
        res.status(500).json({ error: 'Failed to fetch dashboard' });
    }
};

export const getInventories = async (req, res) => {
    try {
        const inventories = await qaService.getInventories({
            search: req.query.search,
            page: req.query.page,
            limit: req.query.limit
        }, resolveTenantId(req));
        res.json(inventories);
    } catch (error) {
        console.error('Error fetching QA inventories:', error);
        res.status(500).json({ error: 'Failed to fetch inventories' });
    }
};

export const getInventoryById = async (req, res) => {
    try {
        const inventory = await qaService.getInventoryById(req.params.id, resolveTenantId(req));
        res.json(inventory);
    } catch (error) {
        console.error('Error fetching QA inventory by id:', error);
        if (error.message === 'Inventory not found') {
            return res.status(404).json({ error: 'Inventory not found' });
        }
        res.status(500).json({ error: 'Failed to fetch inventory' });
    }
};

export const createInventory = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || null;
        const inventory = await qaService.createInventory(req.body || {}, userId, resolveTenantId(req));
        res.status(201).json(inventory);
    } catch (error) {
        console.error('Error creating QA inventory:', error);
        if (INVENTORY_VALIDATION_ERRORS.has(error.message)) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to create inventory' });
    }
};

export const updateInventory = async (req, res) => {
    try {
        const userId = resolveActorUserId(req);
        const updated = await qaService.updateInventory(req.params.id, req.body || {}, userId, resolveTenantId(req));
        res.json(updated);
    } catch (error) {
        console.error('Error updating QA inventory:', error);
        if (error.message === 'Inventory not found') {
            return res.status(404).json({ error: 'Inventory not found' });
        }
        if (INVENTORY_VALIDATION_ERRORS.has(error.message)) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to update inventory' });
    }
};

export const deleteInventory = async (req, res) => {
    try {
        await qaService.deleteInventory(req.params.id, resolveTenantId(req));
        res.status(204).send();
    } catch (error) {
        console.error('Error deleting QA inventory:', error);
        if (error.message === 'Inventory not found') {
            return res.status(404).json({ error: 'Inventory not found' });
        }
        res.status(500).json({ error: 'Failed to delete inventory' });
    }
};

export const getEnvironments = async (req, res) => {
    try {
        const rows = await qaService.getEnvironments({
            search: req.query.search,
            page: req.query.page,
            limit: req.query.limit
        }, resolveTenantId(req));
        res.json(rows);
    } catch (error) {
        console.error('Error fetching QA environments:', error);
        res.status(500).json({ error: 'Failed to fetch environments' });
    }
};

export const getEnvironmentById = async (req, res) => {
    try {
        const row = await qaService.getEnvironmentById(req.params.id, resolveTenantId(req));
        res.json(row);
    } catch (error) {
        console.error('Error fetching QA environment by id:', error);
        if (error.message === 'Environment not found') {
            return res.status(404).json({ error: 'Environment not found' });
        }
        res.status(500).json({ error: 'Failed to fetch environment' });
    }
};

export const createEnvironment = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || null;
        const row = await qaService.createEnvironment(req.body || {}, userId, resolveTenantId(req));
        res.status(201).json(row);
    } catch (error) {
        console.error('Error creating QA environment:', error);
        if (
            error.message === 'Environment name is required'
            || error.message === 'Environment type is invalid'
            || error.message === 'Environment status is invalid'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to create environment' });
    }
};

export const updateEnvironment = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || null;
        const row = await qaService.updateEnvironment(req.params.id, req.body || {}, userId, resolveTenantId(req));
        res.json(row);
    } catch (error) {
        console.error('Error updating QA environment:', error);
        if (error.message === 'Environment not found') {
            return res.status(404).json({ error: 'Environment not found' });
        }
        if (
            error.message === 'Environment name is required'
            || error.message === 'Environment type is invalid'
            || error.message === 'Environment status is invalid'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to update environment' });
    }
};

export const deleteEnvironment = async (req, res) => {
    try {
        await qaService.deleteEnvironment(req.params.id, resolveTenantId(req));
        res.status(204).send();
    } catch (error) {
        console.error('Error deleting QA environment:', error);
        if (error.message === 'Environment not found') {
            return res.status(404).json({ error: 'Environment not found' });
        }
        res.status(500).json({ error: 'Failed to delete environment' });
    }
};

export const getEnvironmentAccounts = async (req, res) => {
    try {
        const rows = await qaService.getEnvironmentAccounts({
            search: req.query.search,
            page: req.query.page,
            limit: req.query.limit
        }, resolveTenantId(req));
        res.json(rows);
    } catch (error) {
        console.error('Error fetching QA environment accounts:', error);
        res.status(500).json({ error: 'Failed to fetch environment accounts' });
    }
};

export const getEnvironmentAccountById = async (req, res) => {
    try {
        const row = await qaService.getEnvironmentAccountById(req.params.id, resolveTenantId(req));
        res.json(row);
    } catch (error) {
        console.error('Error fetching QA environment account by id:', error);
        if (error.message === 'Environment account not found') {
            return res.status(404).json({ error: 'Environment account not found' });
        }
        res.status(500).json({ error: 'Failed to fetch environment account' });
    }
};

export const createEnvironmentAccount = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || null;
        const row = await qaService.createEnvironmentAccount(req.body || {}, userId, resolveTenantId(req));
        res.status(201).json(row);
    } catch (error) {
        console.error('Error creating QA environment account:', error);
        if (
            error.message === 'Environment is required'
            || error.message === 'Account name is required'
            || error.message === 'Account password is required'
        ) {
            return res.status(400).json({ error: error.message });
        }
        if (error.message === 'Environment not found') {
            return res.status(404).json({ error: 'Environment not found' });
        }
        res.status(500).json({ error: 'Failed to create environment account' });
    }
};

export const updateEnvironmentAccount = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || null;
        const row = await qaService.updateEnvironmentAccount(req.params.id, req.body || {}, userId, resolveTenantId(req));
        res.json(row);
    } catch (error) {
        console.error('Error updating QA environment account:', error);
        if (error.message === 'Environment account not found') {
            return res.status(404).json({ error: 'Environment account not found' });
        }
        if (
            error.message === 'Environment is required'
            || error.message === 'Account name is required'
            || error.message === 'Account password is required'
        ) {
            return res.status(400).json({ error: error.message });
        }
        if (error.message === 'Environment not found') {
            return res.status(404).json({ error: 'Environment not found' });
        }
        res.status(500).json({ error: 'Failed to update environment account' });
    }
};

export const deleteEnvironmentAccount = async (req, res) => {
    try {
        await qaService.deleteEnvironmentAccount(req.params.id, resolveTenantId(req));
        res.status(204).send();
    } catch (error) {
        console.error('Error deleting QA environment account:', error);
        if (error.message === 'Environment account not found') {
            return res.status(404).json({ error: 'Environment account not found' });
        }
        res.status(500).json({ error: 'Failed to delete environment account' });
    }
};

export const dispatchTestStepWorkflowRecordStart = async (req, res) => {
    try {
        const result = await qaService.dispatchTestStepWorkflowRecordStart({
            userId: resolveActorUserId(req),
            operationDescription: req.body?.operationDescription,
            expectedResult: req.body?.expectedResult,
            recordMode: req.body?.recordMode,
            startUrl: req.body?.startUrl,
            clientRequestId: req.body?.clientRequestId,
            sourceIdentity: req.body?.sourceIdentity
        });
        res.json(result);
    } catch (error) {
        console.error('Error dispatching QA step workflow record start:', error);
        if (
            error.message === 'userId is required'
            || error.message === 'operationDescription is required'
            || error.message === 'expectedResult is required for agentic mode'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to dispatch workflow record start' });
    }
};

export const dispatchTestStepWorkflowReplay = async (req, res) => {
    try {
        const result = await qaService.dispatchTestStepWorkflowReplay({
            userId: resolveActorUserId(req),
            tenantId: resolveTenantId(req),
            recordingId: req.body?.recordingId,
            clientRequestId: req.body?.clientRequestId,
            environmentAddress: req.body?.environmentAddress,
            filterParamOverrides: req.body?.filterParamOverrides,
            assertionOverrides: req.body?.assertionOverrides,
            replayStepOverrides: req.body?.replayStepOverrides
        });
        res.json(result);
    } catch (error) {
        console.error('Error dispatching QA step workflow replay:', error);
        if (
            error.message === 'userId is required'
            || error.message === 'recordingId is required'
            || error.message === 'recording has no start page url'
            || error.message === 'recording has no task description'
            || error.message === 'Recording not found'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to dispatch workflow replay' });
    }
};

export const getTestStepWorkflowRelayStatus = async (req, res) => {
    try {
        const result = await qaService.getTestStepWorkflowRelayStatus({
            userId: resolveActorUserId(req),
            clientRequestId: req.query?.clientRequestId
        });
        if (!result.relayJob) {
            return res.status(404).json({ error: 'not_found' });
        }
        res.json(result);
    } catch (error) {
        console.error('Error fetching QA step workflow relay status:', error);
        if (
            error.message === 'userId is required'
            || error.message === 'clientRequestId is required'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch workflow relay status' });
    }
};

// --------------- Test Case Archive ---------------

export const createTestCaseArchive = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || null;
        const archive = await qaService.createTestCaseArchive(req.body || {}, userId, resolveTenantId(req));
        res.status(201).json(archive);
    } catch (error) {
        console.error('Error creating test case archive:', error);
        if (error.message === 'Product line is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to create test case archive' });
    }
};

export const getTestCaseArchives = async (req, res) => {
    try {
        const { productLineId } = req.query;
        const archives = await qaService.getTestCaseArchives(productLineId || null, resolveTenantId(req));
        res.json(archives);
    } catch (error) {
        console.error('Error fetching test case archives:', error);
        res.status(500).json({ error: 'Failed to fetch test case archives' });
    }
};

export const getTestCaseArchiveDetail = async (req, res) => {
    try {
        const detail = await qaService.getTestCaseArchiveDetail(req.params.id, resolveTenantId(req));
        res.json(detail);
    } catch (error) {
        console.error('Error fetching test case archive detail:', error);
        if (error.message === 'Archive not found') {
            return res.status(404).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch test case archive detail' });
    }
};

