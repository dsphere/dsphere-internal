
import { jest } from '@jest/globals';

const mockService = {
    getUserConfig: jest.fn(),
    saveUserConfig: jest.fn(),
    disconnectUserMailbox: jest.fn(),
    listUserConfigs: jest.fn(),
    createUserConfig: jest.fn(),
    updateUserConfig: jest.fn(),
    switchUserConfig: jest.fn(),
    deleteUserConfig: jest.fn(),
    testConnection: jest.fn(),
    fetchInboxEmails: jest.fn(),
    sendEmail: jest.fn(),
    syncFolders: jest.fn(),
    getUserFolders: jest.fn(),
    getFolderEmails: jest.fn(),
    getMailboxEmails: jest.fn(),
    getEmailLabels: jest.fn(),
    setEmailLabels: jest.fn(),
    getThreadEmails: jest.fn(),
    getCategoryEmails: jest.fn(),
    batchEmailAction: jest.fn(),
    syncProviderMetadata: jest.fn(),
    setEmailReadStatus: jest.fn(),
    setEmailStarStatus: jest.fn(),
    moveEmailToFolder: jest.fn(),
    moveEmailToTrash: jest.fn(),
    syncFolderEmails: jest.fn(),
    syncAllFolders: jest.fn(),
    getFolderSyncStatus: jest.fn()
};

jest.unstable_mockModule('./email.service.js', () => mockService);

const { 
    getConfig, 
    saveConfig, 
    disconnectMailbox,
    getConfigs,
    createConfig,
    updateConfig,
    switchConfig,
    deleteConfig,
    testConnection, 
    getInboxEmails, 
    sendEmail, 
    syncFolders, 
    getFolders, 
    getFolderEmails, 
    getMailboxEmails,
    getLabels,
    setLabels,
    getThreadEmails,
    getCategoryEmails,
    runBatchAction,
    syncMetadata,
    setReadStatus,
    setStarStatus,
    moveEmail,
    moveEmailToTrash,
    syncFolder, 
    syncAllFolders, 
    getSyncStatus 
} = await import('./email.controller.js');

describe('Email Controller', () => {
    let req;
    let res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            user: { id: 1 },
            body: {},
            query: {},
            headers: {},
            params: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
    });

    describe('getConfig', () => {
        it('should return config when exists', async () => {
            const mockConfig = { imapHost: 'imap.test.com' };
            mockService.getUserConfig.mockResolvedValue(mockConfig);

            await getConfig(req, res);

            expect(mockService.getUserConfig).toHaveBeenCalledWith(1);
            expect(res.json).toHaveBeenCalledWith(mockConfig);
        });

        it('should return empty object when no config', async () => {
            mockService.getUserConfig.mockResolvedValue(null);

            await getConfig(req, res);

            expect(res.json).toHaveBeenCalledWith({});
        });

        it('should handle errors', async () => {
            const error = new Error('Database error');
            mockService.getUserConfig.mockRejectedValue(error);

            await getConfig(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Database error' });
        });
    });

    describe('saveConfig', () => {
        it('should save config successfully', async () => {
            req.body = { imapHost: 'imap.test.com' };
            mockService.saveUserConfig.mockResolvedValue();

            await saveConfig(req, res);

            expect(mockService.saveUserConfig).toHaveBeenCalledWith(1, req.body);
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        it('should ignore invoice fields outside invoice flow', async () => {
            req.body = {
                imapHost: 'imap.test.com',
                invoiceFolder: 'INBOX/Invoices',
                invoiceAutomation: { enabled: true }
            };
            mockService.saveUserConfig.mockResolvedValue();

            await saveConfig(req, res);

            expect(mockService.saveUserConfig).toHaveBeenCalledWith(1, {
                imapHost: 'imap.test.com'
            });
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        it('should keep invoice fields for explicit invoice scope', async () => {
            req.headers['x-email-config-scope'] = 'invoice';
            req.body = {
                imapHost: 'imap.test.com',
                invoiceFolder: 'INBOX/Invoices',
                invoiceAutomation: { enabled: true }
            };
            mockService.saveUserConfig.mockResolvedValue();

            await saveConfig(req, res);

            expect(mockService.saveUserConfig).toHaveBeenCalledWith(1, {
                imapHost: 'imap.test.com',
                invoiceFolder: 'INBOX/Invoices',
                invoiceAutomation: { enabled: true }
            });
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        it('should handle errors', async () => {
            const error = new Error('Save error');
            mockService.saveUserConfig.mockRejectedValue(error);

            await saveConfig(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Save error' });
        });
    });

    describe('disconnectMailbox', () => {
        it('should disconnect mailbox and clear synchronized data', async () => {
            mockService.disconnectUserMailbox.mockResolvedValue({ removedConfig: true, clearedMailboxData: true });

            await disconnectMailbox(req, res);

            expect(mockService.disconnectUserMailbox).toHaveBeenCalledWith(1);
            expect(res.json).toHaveBeenCalledWith({ success: true, removedConfig: true, clearedMailboxData: true });
        });

        it('should handle disconnect errors', async () => {
            const error = new Error('Disconnect failed');
            mockService.disconnectUserMailbox.mockRejectedValue(error);

            await disconnectMailbox(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Disconnect failed' });
        });
    });

    describe('config profiles', () => {
        it('should return profile list', async () => {
            mockService.listUserConfigs.mockResolvedValue([{ id: 1, profileName: 'Default' }]);

            await getConfigs(req, res);

            expect(mockService.listUserConfigs).toHaveBeenCalledWith(1);
            expect(res.json).toHaveBeenCalledWith({ configs: [{ id: 1, profileName: 'Default' }] });
        });

        it('should create config', async () => {
            req.body = { profileName: 'Support', imapHost: 'imap.test.com', smtpHost: 'smtp.test.com', emailAddress: 'a@test.com' };
            mockService.createUserConfig.mockResolvedValue({ id: 9, profile_name: 'Support' });

            await createConfig(req, res);

            expect(mockService.createUserConfig).toHaveBeenCalledWith(1, req.body);
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({ success: true, configId: 9, config: { id: 9, profile_name: 'Support' } });
        });

        it('should update config', async () => {
            req.params.configId = '8';
            req.body = { profileName: 'Finance' };
            mockService.updateUserConfig.mockResolvedValue({ id: 8, profile_name: 'Finance' });

            await updateConfig(req, res);

            expect(mockService.updateUserConfig).toHaveBeenCalledWith(1, 8, req.body);
            expect(res.json).toHaveBeenCalledWith({ success: true, config: { id: 8, profile_name: 'Finance' } });
        });

        it('should reject invalid config id on update', async () => {
            req.params.configId = 'bad';

            await updateConfig(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Invalid config id.' });
        });

        it('should switch config', async () => {
            req.params.configId = '5';
            mockService.switchUserConfig.mockResolvedValue({ success: true, activeConfigId: 5 });

            await switchConfig(req, res);

            expect(mockService.switchUserConfig).toHaveBeenCalledWith(1, 5);
            expect(res.json).toHaveBeenCalledWith({ success: true, activeConfigId: 5 });
        });

        it('should delete config', async () => {
            req.params.configId = '3';
            mockService.deleteUserConfig.mockResolvedValue({ deleted: true, switchedToConfigId: 4 });

            await deleteConfig(req, res);

            expect(mockService.deleteUserConfig).toHaveBeenCalledWith(1, 3);
            expect(res.json).toHaveBeenCalledWith({ success: true, deleted: true, switchedToConfigId: 4 });
        });
    });

    describe('testConnection', () => {
        it('should test connection successfully', async () => {
            const result = { success: true };
            mockService.testConnection.mockResolvedValue(result);
            req.body = { imapHost: 'imap.test.com' };

            await testConnection(req, res);

            expect(mockService.testConnection).toHaveBeenCalledWith(req.body);
            expect(res.json).toHaveBeenCalledWith(result);
        });

        it('should handle errors', async () => {
            const error = new Error('Connection failed');
            mockService.testConnection.mockRejectedValue(error);

            await testConnection(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Connection failed' });
        });
    });

    describe('getInboxEmails', () => {
        it('should get inbox emails with default limit', async () => {
            const emails = [{ id: 1 }];
            mockService.fetchInboxEmails.mockResolvedValue(emails);

            await getInboxEmails(req, res);

            expect(mockService.fetchInboxEmails).toHaveBeenCalledWith(1, 5, false);
            expect(res.json).toHaveBeenCalledWith(emails);
        });

        it('should get inbox emails with custom limit', async () => {
            req.query.limit = '10';
            const emails = [{ id: 1 }];
            mockService.fetchInboxEmails.mockResolvedValue(emails);

            await getInboxEmails(req, res);

            expect(mockService.fetchInboxEmails).toHaveBeenCalledWith(1, 10, false);
            expect(res.json).toHaveBeenCalledWith(emails);
        });

        it('should handle errors', async () => {
            const error = new Error('Fetch error');
            mockService.fetchInboxEmails.mockRejectedValue(error);

            await getInboxEmails(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Fetch error' });
        });
    });

    describe('sendEmail', () => {
        it('should send email successfully', async () => {
            const result = { success: true };
            mockService.sendEmail.mockResolvedValue(result);
            req.body = { to: 'test@test.com', subject: 'Test' };

            await sendEmail(req, res);

            expect(mockService.sendEmail).toHaveBeenCalledWith(1, req.body);
            expect(res.json).toHaveBeenCalledWith(result);
        });

        it('should handle errors', async () => {
            const error = new Error('Send error');
            mockService.sendEmail.mockRejectedValue(error);

            await sendEmail(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Send error' });
        });
    });

    describe('syncFolders', () => {
        it('should sync folders successfully', async () => {
            const folders = ['INBOX', 'Sent'];
            mockService.syncFolders.mockResolvedValue(folders);

            await syncFolders(req, res);

            expect(mockService.syncFolders).toHaveBeenCalledWith(1);
            expect(res.json).toHaveBeenCalledWith({ success: true, folders });
        });

        it('should handle errors', async () => {
            const error = new Error('Sync error');
            mockService.syncFolders.mockRejectedValue(error);

            await syncFolders(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Sync error' });
        });
    });

    describe('getFolders', () => {
        it('should get folders successfully', async () => {
            const folders = [{ name: 'INBOX' }];
            mockService.getUserFolders.mockResolvedValue(folders);

            await getFolders(req, res);

            expect(mockService.getUserFolders).toHaveBeenCalledWith(1);
            expect(res.json).toHaveBeenCalledWith(folders);
        });

        it('should handle errors', async () => {
            const error = new Error('Get folders error');
            mockService.getUserFolders.mockRejectedValue(error);

            await getFolders(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Get folders error' });
        });
    });

    describe('getFolderEmails', () => {
        it('should get folder emails with default pagination', async () => {
            req.params.folderPath = encodeURIComponent('INBOX/Sub');
            const result = { emails: [{ id: 1 }], pagination: { page: 1, pageSize: 50, total: 1, totalPages: 1 } };
            mockService.getFolderEmails.mockResolvedValue(result);

            await getFolderEmails(req, res);

            expect(mockService.getFolderEmails).toHaveBeenCalledWith(1, 'INBOX/Sub', { page: 1, pageSize: 50, q: '' });
            expect(res.json).toHaveBeenCalledWith(result);
        });

        it('should get folder emails with custom pagination', async () => {
            req.params.folderPath = encodeURIComponent('INBOX');
            req.query.page = '2';
            req.query.pageSize = '20';
            const result = { emails: [{ id: 1 }], pagination: { page: 2, pageSize: 20, total: 21, totalPages: 2 } };
            mockService.getFolderEmails.mockResolvedValue(result);

            await getFolderEmails(req, res);

            expect(mockService.getFolderEmails).toHaveBeenCalledWith(1, 'INBOX', { page: 2, pageSize: 20, q: '' });
            expect(res.json).toHaveBeenCalledWith(result);
        });

        it('should pass search keyword to folder email query', async () => {
            req.params.folderPath = encodeURIComponent('INBOX');
            req.query.q = 'invoice';
            const result = { emails: [], pagination: { page: 1, pageSize: 50, total: 0, totalPages: 1 } };
            mockService.getFolderEmails.mockResolvedValue(result);

            await getFolderEmails(req, res);

            expect(mockService.getFolderEmails).toHaveBeenCalledWith(1, 'INBOX', { page: 1, pageSize: 50, q: 'invoice' });
            expect(res.json).toHaveBeenCalledWith(result);
        });

        it('should handle errors', async () => {
            const error = new Error('Get emails error');
            mockService.getFolderEmails.mockRejectedValue(error);
            req.params.folderPath = 'INBOX';

            await getFolderEmails(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Get emails error' });
        });
    });

    describe('getMailboxEmails', () => {
        it('should get mailbox emails with filters', async () => {
            req.query = { page: '2', pageSize: '20', q: 'invoice', folderPath: 'INBOX', categoryKey: 'primary', labelId: '8' };
            const result = { emails: [], pagination: { page: 2, pageSize: 20, total: 0, totalPages: 1 } };
            mockService.getMailboxEmails.mockResolvedValue(result);

            await getMailboxEmails(req, res);

            expect(mockService.getMailboxEmails).toHaveBeenCalledWith(1, {
                page: 2,
                pageSize: 20,
                q: 'invoice',
                folderPath: 'INBOX',
                categoryKey: 'primary',
                labelId: 8,
                threadId: 0
            });
            expect(res.json).toHaveBeenCalledWith(result);
        });
    });

    describe('getLabels', () => {
        it('should return email labels', async () => {
            req.query = { categoryKey: 'social', visibleOnly: 'true' };
            mockService.getEmailLabels.mockResolvedValue([{ id: 1, displayName: 'CATEGORY_SOCIAL' }]);

            await getLabels(req, res);

            expect(mockService.getEmailLabels).toHaveBeenCalledWith(1, { categoryKey: 'social', visibleOnly: true });
            expect(res.json).toHaveBeenCalledWith([{ id: 1, displayName: 'CATEGORY_SOCIAL' }]);
        });
    });

    describe('setLabels', () => {
        it('should set labels for email', async () => {
            req.params.emailId = '22';
            req.body = { labelIds: [1, 2] };
            mockService.setEmailLabels.mockResolvedValue({ id: 22, labelIds: [1, 2], categoryKey: 'primary' });

            await setLabels(req, res);

            expect(mockService.setEmailLabels).toHaveBeenCalledWith(1, 22, [1, 2]);
            expect(res.json).toHaveBeenCalledWith({ success: true, id: 22, labelIds: [1, 2], categoryKey: 'primary' });
        });
    });

    describe('getThreadEmails', () => {
        it('should return thread emails', async () => {
            req.params.threadId = '3';
            req.query = { page: '1', pageSize: '10', q: 'bug' };
            const result = { emails: [{ id: 1 }], pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 } };
            mockService.getThreadEmails.mockResolvedValue(result);

            await getThreadEmails(req, res);

            expect(mockService.getThreadEmails).toHaveBeenCalledWith(1, 3, { page: 1, pageSize: 10, q: 'bug' });
            expect(res.json).toHaveBeenCalledWith(result);
        });
    });

    describe('getCategoryEmails', () => {
        it('should return category filtered emails', async () => {
            req.params.categoryKey = 'updates';
            req.query = { page: '1', pageSize: '15', folderPath: 'INBOX' };
            const result = { emails: [], pagination: { page: 1, pageSize: 15, total: 0, totalPages: 1 } };
            mockService.getCategoryEmails.mockResolvedValue(result);

            await getCategoryEmails(req, res);

            expect(mockService.getCategoryEmails).toHaveBeenCalledWith(1, 'updates', {
                page: 1,
                pageSize: 15,
                q: '',
                folderPath: 'INBOX',
                labelId: 0
            });
            expect(res.json).toHaveBeenCalledWith(result);
        });
    });

    describe('runBatchAction', () => {
        it('should perform batch action', async () => {
            req.body = { action: 'mark_read', emailIds: [1, 2] };
            mockService.batchEmailAction.mockResolvedValue({ action: 'mark_read', total: 2, succeeded: 2, failed: 0, results: [] });

            await runBatchAction(req, res);

            expect(mockService.batchEmailAction).toHaveBeenCalledWith(1, { action: 'mark_read', emailIds: [1, 2] });
            expect(res.json).toHaveBeenCalledWith({ success: true, action: 'mark_read', total: 2, succeeded: 2, failed: 0, results: [] });
        });
    });

    describe('syncMetadata', () => {
        it('should sync provider metadata', async () => {
            req.body = { limit: 120 };
            mockService.syncProviderMetadata.mockResolvedValue({ success: true, scanned: 10, updated: 10 });

            await syncMetadata(req, res);

            expect(mockService.syncProviderMetadata).toHaveBeenCalledWith(1, { limit: 120 });
            expect(res.json).toHaveBeenCalledWith({ success: true, scanned: 10, updated: 10 });
        });
    });

    describe('setReadStatus', () => {
        it('should set email read status', async () => {
            req.params.emailId = '12';
            req.body = { isRead: true };
            mockService.setEmailReadStatus.mockResolvedValue({ id: 12, isRead: true, flags: ['\\Seen'] });

            await setReadStatus(req, res);

            expect(mockService.setEmailReadStatus).toHaveBeenCalledWith(1, 12, true);
            expect(res.json).toHaveBeenCalledWith({ success: true, id: 12, isRead: true, flags: ['\\Seen'] });
        });

        it('should parse read status from string false', async () => {
            req.params.emailId = '12';
            req.body = { isRead: 'false' };
            mockService.setEmailReadStatus.mockResolvedValue({ id: 12, isRead: false, flags: [] });

            await setReadStatus(req, res);

            expect(mockService.setEmailReadStatus).toHaveBeenCalledWith(1, 12, false);
            expect(res.json).toHaveBeenCalledWith({ success: true, id: 12, isRead: false, flags: [] });
        });

        it('should return 400 when email id is invalid', async () => {
            req.params.emailId = 'bad';
            await setReadStatus(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Invalid email id.' });
        });
    });

    describe('setStarStatus', () => {
        it('should set email star status', async () => {
            req.params.emailId = '12';
            req.body = { starred: true };
            mockService.setEmailStarStatus.mockResolvedValue({ id: 12, starred: true, flags: ['\\Flagged'] });

            await setStarStatus(req, res);

            expect(mockService.setEmailStarStatus).toHaveBeenCalledWith(1, 12, true);
            expect(res.json).toHaveBeenCalledWith({ success: true, id: 12, starred: true, flags: ['\\Flagged'] });
        });

        it('should parse star status from string false', async () => {
            req.params.emailId = '12';
            req.body = { starred: 'false' };
            mockService.setEmailStarStatus.mockResolvedValue({ id: 12, starred: false, flags: [] });

            await setStarStatus(req, res);

            expect(mockService.setEmailStarStatus).toHaveBeenCalledWith(1, 12, false);
            expect(res.json).toHaveBeenCalledWith({ success: true, id: 12, starred: false, flags: [] });
        });
    });

    describe('moveEmail', () => {
        it('should move email to target folder', async () => {
            req.params.emailId = '15';
            req.body = { targetFolderPath: 'Archive' };
            mockService.moveEmailToFolder.mockResolvedValue({ id: 15, folderPath: 'Archive' });

            await moveEmail(req, res);

            expect(mockService.moveEmailToFolder).toHaveBeenCalledWith(1, 15, 'Archive');
            expect(res.json).toHaveBeenCalledWith({ success: true, id: 15, folderPath: 'Archive' });
        });
    });

    describe('moveEmailToTrash', () => {
        it('should move email to trash', async () => {
            req.params.emailId = '16';
            mockService.moveEmailToTrash.mockResolvedValue({ id: 16, folderPath: 'Trash' });

            await moveEmailToTrash(req, res);

            expect(mockService.moveEmailToTrash).toHaveBeenCalledWith(1, 16);
            expect(res.json).toHaveBeenCalledWith({ success: true, id: 16, folderPath: 'Trash' });
        });
    });

    describe('syncFolder', () => {
        it('should sync folder with default limit', async () => {
            req.params.folderPath = encodeURIComponent('INBOX');
            const emails = [{ id: 1 }];
            mockService.syncFolderEmails.mockResolvedValue(emails);

            await syncFolder(req, res);

            expect(mockService.syncFolderEmails).toHaveBeenCalledWith(1, 'INBOX', 50);
            expect(res.json).toHaveBeenCalledWith({ success: true, count: 1, emails });
        });

        it('should sync folder with custom limit', async () => {
            req.params.folderPath = encodeURIComponent('INBOX');
            req.body.limit = '100';
            const emails = [{ id: 1 }];
            mockService.syncFolderEmails.mockResolvedValue(emails);

            await syncFolder(req, res);

            expect(mockService.syncFolderEmails).toHaveBeenCalledWith(1, 'INBOX', 100);
            expect(res.json).toHaveBeenCalledWith({ success: true, count: 1, emails });
        });

        it('should handle errors', async () => {
            const error = new Error('Sync folder error');
            mockService.syncFolderEmails.mockRejectedValue(error);
            req.params.folderPath = 'INBOX';

            await syncFolder(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Sync folder error' });
        });
    });

    describe('syncAllFolders', () => {
        it('should sync all folders successfully', async () => {
            const results = { synced: 5 };
            mockService.syncAllFolders.mockResolvedValue(results);

            await syncAllFolders(req, res);

            expect(mockService.syncAllFolders).toHaveBeenCalledWith(1);
            expect(res.json).toHaveBeenCalledWith({ success: true, results });
        });

        it('should handle errors', async () => {
            const error = new Error('Sync all error');
            mockService.syncAllFolders.mockRejectedValue(error);

            await syncAllFolders(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Sync all error' });
        });
    });

    describe('getSyncStatus', () => {
        it('should get sync status successfully', async () => {
            const status = { syncing: true };
            mockService.getFolderSyncStatus.mockResolvedValue(status);

            await getSyncStatus(req, res);

            expect(mockService.getFolderSyncStatus).toHaveBeenCalledWith(1);
            expect(res.json).toHaveBeenCalledWith(status);
        });

        it('should handle errors', async () => {
            const error = new Error('Status error');
            mockService.getFolderSyncStatus.mockRejectedValue(error);

            await getSyncStatus(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Status error' });
        });
    });
});
